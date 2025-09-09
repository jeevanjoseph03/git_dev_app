// server.js

require('dotenv').config(); // Load environment variables
const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
const PORT = 3000;

// Serve static files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Get credentials from .env
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;

// 1. Redirect users to GitHub for authorization
app.get('/auth/github', (req, res) => {
  // We need 'user' scope for profile data and 'repo' scope for public repos.
  // The 'public_repo' scope gives access to public repo data.
  const url = `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&scope=user:email,public_repo,read:user`;
  res.redirect(url);
});

// 2. GitHub redirects back to this endpoint after user authorization
app.get('/github/callback', async (req, res) => {
  const { code } = req.query;

  try {
    // 3. Exchange the temporary code for an access token
    const tokenResponse = await axios.post(
      'https://github.com/login/oauth/access_token',
      {
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        code,
      },
      {
        headers: {
          accept: 'application/json',
        },
      }
    );

    const accessToken = tokenResponse.data.access_token;

    // --- Data Aggregation Logic ---

    // 4. Get User Profile Data
    const userProfileResponse = await axios.get('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const userProfile = userProfileResponse.data;

    // 5. Get User's Public Repositories (paginated if many)
    let allRepos = [];
    let page = 1;
    let hasMoreRepos = true;

    while(hasMoreRepos) {
        const reposResponse = await axios.get(`https://api.github.com/user/repos?type=public&per_page=100&page=${page}`, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
            },
        });
        allRepos = allRepos.concat(reposResponse.data);
        if (reposResponse.data.length < 100) {
            hasMoreRepos = false;
        } else {
            page++;
        }
    }


    // 6. Aggregate Stats
    let totalStars = 0;
    let totalForks = 0;
    const languages = {}; // To store language usage

    allRepos.forEach(repo => {
      totalStars += repo.stargazers_count;
      totalForks += repo.forks_count;

      if (repo.language) {
        languages[repo.language] = (languages[repo.language] || 0) + 1;
      }
    });

    // Determine top languages (simple count for now)
    const sortedLanguages = Object.entries(languages).sort(([, a], [, b]) => b - a);
    const topLanguages = sortedLanguages.slice(0, 3).map(([lang]) => lang); // Get top 3

    const aggregatedData = {
      username: userProfile.login,
      name: userProfile.name,
      avatar_url: userProfile.avatar_url,
      bio: userProfile.bio,
      location: userProfile.location,
      public_repos_count: userProfile.public_repos,
      total_stars: totalStars,
      total_forks: totalForks,
      top_languages: topLanguages.join(', '),
      github_url: userProfile.html_url
    };

    // Send aggregated data back to the frontend
    const dataString = encodeURIComponent(JSON.stringify(aggregatedData));
    res.redirect(`/?data=${dataString}`);

  } catch (error) {
    console.error('Error during GitHub auth or data fetching:', error);
    // Log more details if it's an Axios error
    if (error.response) {
        console.error('GitHub API Error Data:', error.response.data);
        console.error('GitHub API Error Status:', error.response.status);
    }
    res.status(500).send('Authentication or data fetching failed.');
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});