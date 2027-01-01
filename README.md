# charanprojects

A small git site for one owner. You push and clone with normal git. Everyone else can read: files, history, changes, branches and search.

There is no database and no Docker. It is one Node program that runs `git`, keeps its settings in one JSON file, and stores each project as an ordinary bare repository.

## Install or update
On an Ubuntu server that already has Node 22 and Caddy:

    sudo bash deploy/install.sh

It runs beside other apps, has its own user, and can't use more than 420 MB of memory.

## Push from your computer

    git remote add showcase https://projectsbycharan.duckdns.org/ryn.git
    git push showcase main

Sign in as `charan` with the site password. The site also has a "Get new commits from GitHub" button in each project's settings.

## On the server

    sudo charanprojects status | logs | password | backup | remove

## Work on it

    npm ci && npm run build && npm test
    DATA_DIR=./data node dist/server.mjs

`src/git.js` runs git, `src/server.js` answers requests, `src/views.js` holds the pages and `src/code.js` turns files into HTML.
