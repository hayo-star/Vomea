const products = [
    { name: "GPS track tags", price: 15000, image: "/images/gps-tag.svg" },
    { name: "Dog cages and kennels", price: 45000, image: "/images/dog-cage.svg" },
    { name: "Outdoor dog houses", price: 60000, image: "/images/dog-house.svg" },
    { name: "Dematting combs", price: 8000, image: "/images/dematting-comb.svg" },
    { name: "Training collars", price: 12000, image: "/images/training-collar.svg" },
    { name: "Dog grooming kits", price: 10000, image: "/images/grooming-kit.svg" },
    { name: "Dog toys", price: 5000, image: "/images/dog-toys.svg" },
    { name: "Dog food and treats", price: 20000, image: "/images/dog-food.svg" }
];

const express = require("express");
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync("vomea.db");
const crypto = require("crypto");

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    total INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    price INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id)
  );
  CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
`);

console.log("Database ready");
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    image TEXT NOT NULL
  );
`);

const existing = db.prepare("SELECT COUNT(*) AS count FROM products").get();

if (existing.count === 0) {
  const insertProduct = db.prepare(
    "INSERT INTO products (name, price, image) VALUES (?, ?, ?)"
  );
  for (const p of products) {
    insertProduct.run(p.name, p.price, p.image);
  }
  console.log("Products added to database");
}
const app = express();
app.use(express.static("public"));
app.use(express.json());

app.get("/", function (req, res) {
    res.send("Hello from the Vomea server");
});

app.get("/about", function (req, res) {
    res.send("This is the about page of the Vomea server");
});

app.get("/products", (req, res) => {
  const rows = db.prepare("SELECT id, name, price, image FROM products").all();
  res.json(rows);
});

app.delete("/products/:id", requireAdmin, (req, res) => {
  const result = db
    .prepare("DELETE FROM products WHERE id = ?")
    .run(req.params.id);

  if (result.changes === 0) {
    return res.status(404).json({ message: "Product not found" });
  }
  res.json({ message: "Product deleted" });
});

app.put("/products/:id", requireAdmin, (req, res) => {
  const { name, price, image } = req.body;

  const result = db
    .prepare("UPDATE products SET name = ?, price = ?, image = ? WHERE id = ?")
    .run(name, price, image, req.params.id);

  if (result.changes === 0) {
    return res.status(404).json({ message: "Product not found" });
  }
  res.json({ message: "Product updated" });
});

app.post("/products", requireAdmin, (req, res) => {
  const { name, price, image } = req.body;

  const result = db
    .prepare("INSERT INTO products (name, price, image) VALUES (?, ?, ?)")
    .run(name, price, image);

  res.json({ message: "Product added", productId: Number(result.lastInsertRowid) });
});

app.get("/products/count", (req, res) => {
  const row = db.prepare("SELECT COUNT(*) AS count FROM products").get();
  res.json({ count: row.count });
});

app.post("/orders", requireLogin, (req, res) => {
  const { items, total } = req.body;

  const insertOrder = db.prepare("INSERT INTO orders (total, user_id) VALUES (?, ?)");
  const result = insertOrder.run(total, req.user.id);
  const orderId = Number(result.lastInsertRowid);

  const insertItem = db.prepare(
    "INSERT INTO order_items (order_id, product_name, price) VALUES (?, ?, ?)"
  );
  for (const item of items) {
    insertItem.run(orderId, item.name, item.price);
  }

  res.json({ message: "Order received", orderId });
});

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

app.post("/register", (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password || password.length < 8) {
    return res.status(400).json({
      message: "Name, email and a password of at least 8 characters are required"
    });
  }

  const cleanEmail = email.trim().toLowerCase();

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail);
  if (existing) {
    return res.status(409).json({ message: "That email is already registered" });
  }

  const result = db
    .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
    .run(name, cleanEmail, hashPassword(password));

  res.json({ message: "Account created", userId: Number(result.lastInsertRowid) });
});

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const attempt = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(attempt, Buffer.from(hash, "hex"));
}

app.post("/login", (req, res) => {
  const { email, password } = req.body;

  const user = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get((email || "").trim().toLowerCase());

  if (!user || !verifyPassword(password || "", user.password_hash)) {
    return res.status(401).json({ message: "Wrong email or password" });
  }

  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, user.id);

  res.setHeader(
    "Set-Cookie",
    `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`
  );
  res.json({ message: "Logged in", name: user.name });
});

function getCurrentUser(req) {
  const cookieHeader = req.headers.cookie || "";
  const match = cookieHeader.split("; ").find(c => c.startsWith("session="));
  if (!match) return null;

  const token = match.slice("session=".length);
  const user = db
    .prepare(`
      SELECT users.id, users.name, users.email, users.role
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token = ?
    `)
    .get(token);

  return user || null;
}
function requireLogin(req, res, next) {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ message: "Please log in first" });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ message: "Please log in first" });
  }
  if (user.role !== "admin") {
    return res.status(403).json({ message: "Admins only" });
  }
  req.user = user;
  next();
}

app.get("/me", requireLogin, (req, res) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ message: "Not logged in" });
  }
  res.json(user);
});

app.post("/logout", (req, res) => {
  const cookieHeader = req.headers.cookie || "";
  const match = cookieHeader.split("; ").find(c => c.startsWith("session="));

  if (match) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(match.slice("session=".length));
  }

  res.setHeader("Set-Cookie", "session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
  res.json({ message: "Logged out" });
});

app.get("/orders", requireLogin, (req, res) => {
  const allOrders =
    req.user.role === "admin"
      ? db.prepare("SELECT * FROM orders").all()
      : db.prepare("SELECT * FROM orders WHERE user_id = ?").all(req.user.id);

  const getItems = db.prepare(
    "SELECT product_name, price FROM order_items WHERE order_id = ?"
  );

  for (const order of allOrders) {
    order.items = getItems.all(order.id);
  }

  res.json(allOrders);
});

app.listen(3000, function () {
  console.log("Server running on http://localhost:3000");
});

