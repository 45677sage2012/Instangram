require("dotenv").config();
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  console.error("Set JWT_SECRET in .env before starting.");
  process.exit(1);
}
const DATA = path.join(__dirname, "data");
const UPLOADS = path.join(__dirname, "uploads");
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

const db = new Database(path.join(DATA, "instangram.db"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
 email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, display_name TEXT,
 bio TEXT DEFAULT '', avatar TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS posts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
 caption TEXT DEFAULT '', media TEXT NOT NULL, media_type TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS likes (
 user_id INTEGER NOT NULL, post_id INTEGER NOT NULL, PRIMARY KEY(user_id, post_id)
);
CREATE TABLE IF NOT EXISTS comments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
 post_id INTEGER NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS follows (
 follower_id INTEGER NOT NULL, followed_id INTEGER NOT NULL,
 PRIMARY KEY(follower_id, followed_id)
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL,
 receiver_id INTEGER NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use("/uploads", express.static(UPLOADS));
app.use(express.static(path.join(__dirname, "public")));

const storage = multer.diskStorage({
 destination: (_, __, cb) => cb(null, UPLOADS),
 filename: (_, file, cb) => cb(null, Date.now() + "-" + Math.random().toString(36).slice(2) + path.extname(file.originalname).toLowerCase())
});
const upload = multer({
 storage,
 limits: { fileSize: 50 * 1024 * 1024 },
 fileFilter: (_, file, cb) => {
   const ok = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm|quicktime))$/.test(file.mimetype);
   cb(ok ? null : new Error("Only JPG, PNG, GIF, WEBP, MP4, WEBM or MOV files are allowed."), ok);
 }
});

function auth(req, res, next) {
 const token = req.cookies.ig_session;
 if (!token) return res.status(401).json({ error: "Please log in." });
 try { req.user = jwt.verify(token, SECRET); next(); }
 catch { res.clearCookie("ig_session"); return res.status(401).json({ error: "Session expired. Please log in again." }); }
}
function publicUser(u) {
 return { id: u.id, username: u.username, display_name: u.display_name || u.username, bio: u.bio || "", avatar: u.avatar || "" };
}
function postShape(p, viewerId) {
 const likes = db.prepare("SELECT COUNT(*) n FROM likes WHERE post_id=?").get(p.id).n;
 const comments = db.prepare("SELECT COUNT(*) n FROM comments WHERE post_id=?").get(p.id).n;
 const liked = viewerId ? !!db.prepare("SELECT 1 FROM likes WHERE post_id=? AND user_id=?").get(p.id, viewerId) : false;
 return { ...p, likes, comments, liked };
}

app.post("/api/register", async (req, res) => {
 try {
  let { username, email, password, display_name } = req.body || {};
  username = String(username || "").trim().toLowerCase();
  email = String(email || "").trim().toLowerCase();
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) return res.status(400).json({ error: "Username must be 3–24 characters (letters, numbers, _ or .)." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (typeof password !== "string" || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  const hash = await bcrypt.hash(password, 12);
  const result = db.prepare("INSERT INTO users(username,email,password_hash,display_name) VALUES(?,?,?,?)")
   .run(username, email, hash, String(display_name || username).slice(0,50));
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(result.lastInsertRowid);
  const token = jwt.sign({ id: user.id, username: user.username }, SECRET, { expiresIn: "7d" });
  res.cookie("ig_session", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7*24*60*60*1000 });
  res.json({ user: publicUser(user) });
 } catch (e) {
  res.status(400).json({ error: String(e.message).includes("UNIQUE") ? "That username or email is already registered." : "Could not create account." });
 }
});
app.post("/api/login", async (req, res) => {
 const identity = String(req.body?.identity || "").trim().toLowerCase();
 const user = db.prepare("SELECT * FROM users WHERE username=? OR email=?").get(identity, identity);
 if (!user || !(await bcrypt.compare(String(req.body?.password || ""), user.password_hash))) return res.status(401).json({ error: "Incorrect username/email or password." });
 const token = jwt.sign({ id: user.id, username: user.username }, SECRET, { expiresIn: "7d" });
 res.cookie("ig_session", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7*24*60*60*1000 });
 res.json({ user: publicUser(user) });
});
app.post("/api/logout", (req,res) => { res.clearCookie("ig_session"); res.json({ ok:true }); });
app.get("/api/me", auth, (req,res) => {
 const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
 res.json({ user: publicUser(u) });
});
app.put("/api/profile", auth, (req,res) => {
 const { display_name, bio } = req.body || {};
 db.prepare("UPDATE users SET display_name=?, bio=? WHERE id=?")
 .run(String(display_name || "").slice(0,50), String(bio || "").slice(0,160), req.user.id);
 res.json({ user: publicUser(db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id)) });
});
app.get("/api/feed", (req,res) => {
 const rows = db.prepare(`SELECT p.*,u.username,u.display_name,u.avatar FROM posts p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC LIMIT 80`).all();
 res.json({ posts: rows.map(p => postShape(p, req.user?.id)) });
});
app.get("/api/reels", (req,res) => {
 const rows = db.prepare(`SELECT p.*,u.username,u.display_name,u.avatar FROM posts p JOIN users u ON u.id=p.user_id WHERE p.media_type='video' ORDER BY p.id DESC LIMIT 80`).all();
 res.json({ posts: rows.map(p => postShape(p, req.user?.id)) });
});
app.post("/api/posts", auth, upload.single("media"), (req,res) => {
 if (!req.file) return res.status(400).json({ error: "Choose a photo or video first." });
 const type = req.file.mimetype.startsWith("video/") ? "video" : "image";
 const result = db.prepare("INSERT INTO posts(user_id,caption,media,media_type) VALUES(?,?,?,?)")
 .run(req.user.id, String(req.body.caption || "").slice(0,2200), "/uploads/"+req.file.filename, type);
 res.json({ id: result.lastInsertRowid, ok:true });
});
app.post("/api/posts/:id/like", auth, (req,res) => {
 const id = Number(req.params.id);
 const exists = db.prepare("SELECT 1 FROM likes WHERE user_id=? AND post_id=?").get(req.user.id,id);
 if (exists) db.prepare("DELETE FROM likes WHERE user_id=? AND post_id=?").run(req.user.id,id);
 else db.prepare("INSERT OR IGNORE INTO likes(user_id,post_id) VALUES(?,?)").run(req.user.id,id);
 res.json({ liked: !exists });
});
app.get("/api/posts/:id/comments", (req,res) => {
 const rows = db.prepare(`SELECT c.*,u.username FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.id`).all(Number(req.params.id));
 res.json({ comments: rows });
});
app.post("/api/posts/:id/comments", auth, (req,res) => {
 const body = String(req.body?.body || "").trim().slice(0,500);
 if (!body) return res.status(400).json({error:"Write a comment first."});
 db.prepare("INSERT INTO comments(user_id,post_id,body) VALUES(?,?,?)").run(req.user.id,Number(req.params.id),body);
 res.json({ok:true});
});
app.get("/api/users/:username", (req,res) => {
 const u = db.prepare("SELECT * FROM users WHERE username=?").get(String(req.params.username).toLowerCase());
 if (!u) return res.status(404).json({error:"User not found."});
 const posts = db.prepare("SELECT * FROM posts WHERE user_id=? ORDER BY id DESC").all(u.id);
 res.json({ user:publicUser(u), posts:posts.map(p=>postShape(p,req.user?.id)),
 followers:db.prepare("SELECT COUNT(*) n FROM follows WHERE followed_id=?").get(u.id).n,
 following:db.prepare("SELECT COUNT(*) n FROM follows WHERE follower_id=?").get(u.id).n });
});
app.post("/api/users/:id/follow", auth, (req,res) => {
 const id = Number(req.params.id);
 if (id === req.user.id) return res.status(400).json({error:"You cannot follow yourself."});
 const found = db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND followed_id=?").get(req.user.id,id);
 if (found) db.prepare("DELETE FROM follows WHERE follower_id=? AND followed_id=?").run(req.user.id,id);
 else db.prepare("INSERT OR IGNORE INTO follows(follower_id,followed_id) VALUES(?,?)").run(req.user.id,id);
 res.json({following:!found});
});
app.get("/api/users/search/:q", (req,res) => {
 const q = "%"+String(req.params.q).slice(0,40)+"%";
 res.json({users:db.prepare("SELECT id,username,display_name,avatar FROM users WHERE username LIKE ? OR display_name LIKE ? LIMIT 20").all(q,q)});
});
app.get("/api/chats", auth, (req,res) => {
 const rows = db.prepare(`SELECT m.*,u.username AS other_username FROM messages m JOIN users u ON u.id=CASE WHEN m.sender_id=? THEN m.receiver_id ELSE m.sender_id END WHERE m.sender_id=? OR m.receiver_id=? ORDER BY m.id DESC LIMIT 100`).all(req.user.id,req.user.id,req.user.id);
 res.json({messages:rows.reverse()});
});
app.get("/api/messages/:userId", auth, (req,res) => {
 const other = Number(req.params.userId);
 const rows = db.prepare(`SELECT m.*,u.username AS sender_username FROM messages m JOIN users u ON u.id=m.sender_id WHERE (sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?) ORDER BY m.id ASC LIMIT 200`).all(req.user.id,other,other,req.user.id);
 res.json({messages:rows});
});
app.post("/api/messages/:userId", auth, (req,res) => {
 const body = String(req.body?.body || "").trim().slice(0,2000);
 if (!body) return res.status(400).json({error:"Message cannot be empty."});
 const other = Number(req.params.userId);
 db.prepare("INSERT INTO messages(sender_id,receiver_id,body) VALUES(?,?,?)").run(req.user.id,other,body);
 res.json({ok:true});
});
app.get("/api/health", (_,res)=>res.json({ok:true,app:"Instangram"}));
app.use((err,req,res,next) => { console.error(err); res.status(400).json({error:err.message || "Request failed."}); });

app.listen(PORT, () => console.log(`Instangram running at http://localhost:${PORT}`));
