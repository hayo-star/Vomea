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

app.delete("/products/:id", (req, res) => {
  const result = db
    .prepare("DELETE FROM products WHERE id = ?")
    .run(req.params.id);

  if (result.changes === 0) {
    return res.status(404).json({ message: "Product not found" });
  }
  res.json({ message: "Product deleted" });
});

app.put("/products/:id", (req, res) => {
  const { name, price, image } = req.body;

  const result = db
    .prepare("UPDATE products SET name = ?, price = ?, image = ? WHERE id = ?")
    .run(name, price, image, req.params.id);

  if (result.changes === 0) {
    return res.status(404).json({ message: "Product not found" });
  }
  res.json({ message: "Product updated" });
});

app.post("/products", (req, res) => {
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

app.post("/orders", (req, res) => {
  const { items, total } = req.body;

  const insertOrder = db.prepare("INSERT INTO orders (total) VALUES (?)");
  const result = insertOrder.run(total);
  const orderId = Number(result.lastInsertRowid);

  const insertItem = db.prepare(
    "INSERT INTO order_items (order_id, product_name, price) VALUES (?, ?, ?)"
  );
  for (const item of items) {
    insertItem.run(orderId, item.name, item.price);
  }

  res.json({ message: "Order received", orderId });
});

app.listen(3000, function () {
  console.log("Server running on http://localhost:3000");
});

app.get("/orders", (req, res) => {
  const allOrders = db.prepare("SELECT * FROM orders").all();
  const getItems = db.prepare(
    "SELECT product_name, price FROM order_items WHERE order_id = ?"
  );

  for (const order of allOrders) {
    order.items = getItems.all(order.id);
  }

  res.json(allOrders);
});