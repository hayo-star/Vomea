const productList = document.getElementById("productList");

function saveCart() {
    localStorage.setItem("vomeaCart", JSON.stringify(cart));
}

function loadCart() {
    try {
        const saved = localStorage.getItem("vomeaCart");
        return saved ? JSON.parse(saved) : [];
    } catch (error) {
        return [];
    }
}

let cartCount = 0;
let cart = loadCart();
const cartCountDisplay = document.getElementById("cartCount");
let cartTotal = 0;
const cartTotalDisplay = document.getElementById("cartTotal");

function updateCartDisplay() {
    cartCount = cart.length;
    cartTotal = 0;
    for (let i = 0; i < cart.length; i++) {
        cartTotal = cartTotal + cart[i].price;
    }
    cartCountDisplay.textContent = cartCount;
    cartTotalDisplay.textContent = cartTotal;
}

updateCartDisplay();

function showProducts(products, isAdmin) {
    productList.innerHTML = "";

    for (let i = 0; i < products.length; i++) {
        const li = document.createElement("li");
        li.textContent = products[i].name + " - ₦" + products[i].price + " ";

        const img = document.createElement("img");
        img.src = products[i].image;
        img.alt = products[i].name;
        li.prepend(img);

        const addBtn = document.createElement("button");
        addBtn.textContent = "Add to cart";
        addBtn.addEventListener("click", function () {
            cart.push(products[i]);
            saveCart();
            updateCartDisplay();
        });
        li.appendChild(addBtn);

        if (isAdmin) {
            const priceBtn = document.createElement("button");
            priceBtn.textContent = "Edit price";
            priceBtn.addEventListener("click", function () {
                const answer = prompt("New price for " + products[i].name + " (₦):", products[i].price);
                if (answer === null) {
                    return;
                }
                const newPrice = Number(answer);
                if (!Number.isInteger(newPrice) || newPrice <= 0) {
                    alert("Please enter a whole number above 0.");
                    return;
                }
                fetch("/products/" + products[i].id, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        name: products[i].name,
                        price: newPrice,
                        image: products[i].image
                    })
                })
                    .then(function (response) {
                        return response.json();
                    })
                    .then(function () {
                        loadProducts();
                    });
            });
            li.appendChild(priceBtn);

            const deleteBtn = document.createElement("button");
            deleteBtn.textContent = "Delete";
            deleteBtn.addEventListener("click", function () {
                if (!confirm("Delete " + products[i].name + "?")) {
                    return;
                }
                fetch("/products/" + products[i].id, { method: "DELETE" })
                    .then(function (response) {
                        return response.json();
                    })
                    .then(function () {
                        loadProducts();
                    });
            });
            li.appendChild(deleteBtn);
        }

        productList.appendChild(li);
    }
}

function loadProducts() {
    fetch("/me")
        .then(function (response) {
            return response.ok ? response.json() : null;
        })
        .then(function (user) {
            const isAdmin = user !== null && user.role === "admin";
            fetch("/products")
                .then(function (response) {
                    return response.json();
                })
                .then(function (products) {
                    showProducts(products, isAdmin);
                });
        });
}

loadProducts();

const button = document.getElementById("orderBtn");
const message = document.getElementById("message");
const title = document.getElementById("title");

button.addEventListener("click", function () {
    if (cartCount === 0) {
        message.textContent = "Your cart is empty.";
    } else {
        fetch("/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: cart, total: cartTotal })
        })
            .then(function (response) {
                if (response.status === 401) {
                    message.innerHTML = 'Please <a href="/login.html">log in</a> to place an order.';
                    return null;
                }
                return response.json();
            })
            .then(function (data) {
                if (!data) {
                    return;
                }
                message.textContent = "Woof! Order #" + data.orderId + " of ₦" + cartTotal + " is processing!";
                title.textContent = "Thank you for shopping at Vomea";
                cart = [];
                saveCart();
                updateCartDisplay();
            });
    }
});