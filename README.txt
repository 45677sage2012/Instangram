INSTANGRAM — CUSTOMIZABLE SOCIAL WEBSITE STARTER
=================================================

WHAT IS INCLUDED
- Instagram-inspired responsive website called Instangram
- Create account and log in with username/email
- Secure password hashing (bcrypt); passwords are never stored as plain text
- Feed with photo and video posts
- Reels page (video posts appear there)
- Like posts, comment, copy a post link
- Search users, view profiles, follow/unfollow
- Basic one-to-one text messaging (messages refresh every 5 seconds)
- Edit display name and bio
- Easy branding/theme settings in public/config.js

RUN ON YOUR COMPUTER
1. Install Node.js 18 or newer.
2. Extract this ZIP.
3. Open a terminal in this folder.
4. Run: npm install
5. Copy .env.example to .env
6. Put a long random value after JWT_SECRET= in .env
7. Run: npm start
8. Open http://localhost:3000

CUSTOMIZE
Open public/config.js and edit:
- name / logoText
- tagline
- accent / accent2 (hex colours)
- welcomeTitle / welcomeText

The website's layout and styles are in public/index.html and public/style.css.
Interactive browser code is in public/app.js.
Backend/database code is in server.js.

IMPORTANT BEFORE PUBLIC LAUNCH
- Deploy the Node app to a host that supports persistent storage.
- Keep .env private; never publish JWT_SECRET.
- Configure HTTPS in production (secure cookies require HTTPS).
- Use persistent storage for the data/ and uploads/ folders, otherwise user accounts and media may disappear on redeploy.
- Add rate limiting, email verification, reporting/moderation, backups, privacy policy and terms before opening to the public.
- Do not commit .env, database files, or private user data to GitHub.

CURRENT MVP LIMITATIONS
- This is a working starter, not a complete Instagram clone.
- Stories, push notifications, video editing tools, group chats, voice/video calls,
  message media/reel forwarding, password reset, admin dashboard and live WebSocket
  messaging are not implemented yet.
- The message feature currently supports basic text messages only.
- The reels feed shows uploaded videos; it does not yet include an in-app reel editor.
- The app is not yet deployed online. Localhost is visible only on the computer running it.
