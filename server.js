// server.js
require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const session = require('express-session');

const admin = require('firebase-admin');
const db = require('./firebaseAdmin');

const app = express();
const PORT = process.env.PORT || 3000;

/* -------------------- MIDDLEWARE -------------------- */

app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(session({
  secret: 'techmedic-secret-key',
  resave: false,
  saveUninitialized: false
}));

/* -------------------- CONSTANTS -------------------- */

const ADMIN_USER = 'thedreamstore@admin';
const ADMIN_PASS = 'creationmbd@7579';


app.use(async (req, res, next) => {
  res.locals.user = null;

  const sessionCookie = req.cookies.session;
  if (!sessionCookie) return next();

  try {
    const decoded = await admin
      .auth()
      .verifySessionCookie(sessionCookie, true);

    res.locals.user = decoded;
  } catch (err) {
    res.locals.user = null;
  }

  next();
});



app.post('/sessionLogin', async (req, res) => {
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ error: 'Missing token' });
  }

  try {
    const expiresIn = 5 * 24 * 60 * 60 * 1000; // 5 days

    // ✅ Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(token);

    // ✅ Create session cookie
    const sessionCookie = await admin
      .auth()
      .createSessionCookie(token, { expiresIn });

    res.cookie('session', sessionCookie, {
      httpOnly: true,
      secure: false, // true only on HTTPS
      sameSite: 'lax',
      maxAge: expiresIn
    });

    // 🔥 CREATE / UPDATE USER IN FIRESTORE
    await db.collection("users").doc(decodedToken.uid).set(
      {
        uid: decodedToken.uid,
        email: decodedToken.email || null,
        name: decodedToken.name || "",
        role: "user",
        lastLoginAt: new Date(),
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Session login error:', err);
    res.status(401).json({ error: 'Unauthorized' });
  }
});



// For debugging: import ejs to render files manually
const ejs = require('ejs');

// View engine (EJS)
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware



function requireAdmin(req, res, next) {
  if (req.session.isAdmin) {
    return next();
  }
  res.redirect('/admin-login');
}
// Serve static assets, but don't automatically serve `public/index.html` for the root URL.
// This allows the Express route for '/' to render the EJS view instead of the placeholder file.
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

// Database simulation (using JSON files) 
// const PRODUCTS_FILE = 'data/products.json';


// Ensure data directory exists
if (!fs.existsSync('data')) {
  fs.mkdirSync('data');
}

// Initialize data files if they don't exist
const initializeFile = (filePath, defaultValue = []) => {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultValue, null, 2));
  }
};

// initializeFile(PRODUCTS_FILE, [
//   {
//     id: 1,
//     name: "4440 IC",
//     category: "Audio IC",
//     price: 400,
//     description: "High-quality audio amplifier IC",
//     imageURL: "placeholder.svg",
//     features: "Audio IC, H-plus, 14 Pins",
//     quantity: 10,
//     inStock: true
//   },
//   {
//     id: 2,
//     name: "555 IC",
//     category: "Timer IC",
//     price: 300,
//     description: "Versatile timer IC for various applications",
//     imageURL: "placeholder.svg",
//     features: "Timer IC, B-plus, 8 Pins",
//     quantity: 8,
//     inStock: true
//   }
// ]);
// initializeFile(CART_FILE);
// initializeFile(ORDERS_FILE);
// initializeFile(CUSTOMERS_FILE);

// Helper functions to read/write data

const toBoolean = (value, defaultValue = false) => {
  if (value === undefined || value === null || value === '') return defaultValue;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return defaultValue;
    return ['true', '1', 'yes', 'on'].includes(normalized);
  }
  return defaultValue;
};

const computeTotals = (cartItems = []) => {
  const subtotal = Array.isArray(cartItems)
    ? cartItems.reduce((sum, item) => sum + (Number(item.price) * Number(item.quantity || 1)), 0)
    : 0;
  const shipping = subtotal > 0 ? 70 : 0;
  const total = subtotal + shipping;
  return { subtotal, shipping, total };
};



// Routes

app.get('/logout', (req, res) => {
  res.clearCookie('session'); // ✅ correct cookie

  if (req.session) {
    req.session.destroy(() => {
      res.redirect('/');
    });
  } else {
    res.redirect('/');
  }
});


// Products
app.get('/products', async (req, res) => {
  try {
    const snapshot = await db.collection("products").get();

    const products = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    res.json(products);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load products" });
  }
});

app.get('/terms', (req, res) => {
  res.render('terms');

});
app.get('/products/:id', async (req, res) => {
  try {
    const doc = await db.collection("products").doc(req.params.id).get();

    if (!doc.exists) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json({
      id: doc.id,
      ...doc.data()
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load product" });
  }
});


// Cart
app.get('/cart', async (req, res) => {
  try {
    const user = res.locals.user;
    if (!user) {
      return res.json({ items: [] });
    }

    const cartDoc = await db.collection("carts").doc(user.uid).get();

    if (!cartDoc.exists) {
      return res.json({ items: [] });
    }

    const data = cartDoc.data();

    res.json({
      items: Array.isArray(data.items) ? data.items : []
    });
  } catch (err) {
    console.error("Cart fetch error:", err);
    res.status(500).json({ error: "Failed to load cart" });
  }
});

// Add item to cart
app.post('/cart', async (req, res) => {
  try {
    const user = res.locals.user;
    if (!user) {
      return res.status(401).json({ error: "Login required" });
    }

    const { productId, quantity = 1 } = req.body;

    if (!productId) {
      return res.status(400).json({ error: "productId is required" });
    }

    const productRef = db.collection("products").doc(String(productId));
    const productSnap = await productRef.get();

    if (!productSnap.exists) {
      return res.status(404).json({ error: "Product not found" });
    }

    const product = productSnap.data();
    const cartRef = db.collection("carts").doc(user.uid);
    const cartSnap = await cartRef.get();

    let items = cartSnap.exists ? cartSnap.data().items || [] : [];

    const index = items.findIndex(
      i => String(i.productId) === String(productId)
    );

    if (index >= 0) {
      items[index].quantity += Number(quantity);
    } else {
      items.push({
        productId: String(productId),
        name: product.name,
        price: Number(product.price),
        quantity: Number(quantity)
      });
    }

    await cartRef.set(
      {
        items,
        updatedAt: new Date()
      },
      { merge: true }
    );

    res.json({ success: true, items });
  } catch (err) {
    console.error("POST /cart error:", err);
    res.status(500).json({ error: "Failed to add item to cart" });
  }
});
// Update cart item quantity
app.put('/cart', async (req, res) => {
  try {
    const user = res.locals.user;
    if (!user) return res.status(401).json({ error: "Login required" });

    const { productId, quantity } = req.body;
    if (!productId || quantity < 1) {
      return res.status(400).json({ error: "Invalid data" });
    }

    const cartRef = db.collection("carts").doc(user.uid);
    const cartSnap = await cartRef.get();

    if (!cartSnap.exists) {
      return res.json({ items: [] });
    }

    const items = cartSnap.data().items || [];

    const index = items.findIndex(
      i => String(i.productId) === String(productId)
    );

    if (index === -1) {
      return res.status(404).json({ error: "Item not found in cart" });
    }

    items[index].quantity = Number(quantity);

    await cartRef.set(
      { items, updatedAt: new Date() },
      { merge: true }
    );

    res.json({ success: true, items });
  } catch (err) {
    console.error("PUT /cart error:", err);
    res.status(500).json({ error: "Failed to update cart" });
  }
});




app.delete('/cart/:productId', async (req, res) => {
  try {
    const user = res.locals.user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const cartRef = db.collection("carts").doc(user.uid);
    const doc = await cartRef.get();
    if (!doc.exists) return res.json({ success: true });

    const items = doc.data().items.filter(
      i => String(i.productId) !== String(req.params.productId)
    );

   await cartRef.set(
  {
    items,
    updatedAt: new Date()
  },
  { merge: true }
);


    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to remove item" });
  }
});



// Checkout
app.post('/checkout', async (req, res) => {
  const { customerInfo } = req.body;
 const user = res.locals.user;
 if (!user) return res.status(401).json({ error: "Login required" });

 const cartDoc = await db.collection("carts").doc(user.uid).get();
 const cart = cartDoc.exists ? (cartDoc.data().items || []) : [];
  
  if (cart.length === 0) {
    return res.status(400).json({ error: 'Cart is empty' });
  }
  
  // Save customer info
await db.collection("customers").add({
  ...customerInfo,
  userId: res.locals.user.uid,
  createdAt: new Date()
});

  
// 🔥 CREATE ORDER BEFORE UPI PAYMENT

const normalizedCart = cart.map(item => ({
  id: item.productId,
  name: item.name,
  price: Number(item.price),
  quantity: Number(item.quantity)
}));

const totals = computeTotals(normalizedCart);

const orderRef = db.collection("orders").doc();
const orderId = orderRef.id;

await orderRef.set({
  orderId,
  userId: user.uid,
  customerInfo,
  products: normalizedCart,
  subtotal: totals.subtotal,
  shipping: totals.shipping,
  total: totals.total,
  paymentMethod: "manual-upi",
  paymentStatus: "pending",
  status: "awaiting_payment",
  createdAt: new Date()
});

// ⚠️ DO NOT CLEAR CART HERE

return res.json({
  success: true,
  orderId
});

});

// Payment
app.post('/payment', async (req, res) => {
  try {
    if (!res.locals.user) {
      return res.status(401).json({ error: "Login required" });
    }

    const { paymentMethod, orderDetails } = req.body;

    // ❌ UPI handled separately
    if (paymentMethod === "upi") {
      return res.status(400).json({ error: "Use UPI payment page" });
    }

    const cartDoc = await db.collection("carts").doc(res.locals.user.uid).get();
    const cart = cartDoc.exists ? cartDoc.data().items : [];

    if (!cart || cart.length === 0) {
      return res.status(400).json({ error: "Cart is empty" });
    }

    const normalizedCart = cart.map(item => ({
      id: item.productId,
      name: item.name,
      price: Number(item.price) || 0,
      quantity: Number(item.quantity) || 1
    }));
    const invalidItem = normalizedCart.find(i => !i.id);
if (invalidItem) {
  return res.status(400).json({
    error: "Invalid cart item. Product ID missing."
  });
}


    const orderId = "ORD-" + Date.now();
    const totals = computeTotals(normalizedCart);

    // ✅ CREATE ORDER
    await db.collection("orders").doc(orderId).set({
      orderId,
      userId: res.locals.user.uid,
      customerInfo: orderDetails.customerInfo,
      products: normalizedCart,
      total: totals.total,
      paymentMethod,
      paymentStatus: "completed",
      status: "confirmed",
      createdAt: new Date()
    });

    // ✅ CREATE PAYMENT
    await db.collection("payments").add({
      orderId,
      userId: res.locals.user.uid,
      method: paymentMethod,
      amount: totals.total,
      status: "completed",
      verifiedBy: "system",
      createdAt: new Date()
    });

    // ✅ CLEAR CART
    await db.collection("carts").doc(res.locals.user.uid).delete();

    res.json({ success: true, orderId });
  } catch (err) {
    console.error("Payment error:", err);
    res.status(500).json({ error: "Payment failed" });
  }
});


app.post('/confirm-upi', async (req, res) => {
  try {
    if (!res.locals.user) {
      return res.status(401).json({ error: "Login required" });
    }

    const { orderId, utr, upi, amount } = req.body;

    if (!orderId || !utr) {
      return res.status(400).json({ error: "Missing orderId or UTR" });
    }

    // 1️⃣ Fetch existing order
    const orderRef = db.collection("orders").doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return res.status(404).json({ error: "Order not found" });
    }

    const order = orderSnap.data();

 if (order.paymentStatus === "completed") {
  return res.status(400).json({ error: "Order already paid" });
}

if (order.paymentStatus === "pending_verification") {
  return res.status(400).json({ error: "Payment already submitted for verification" });
}


    // 2️⃣ Prevent UTR reuse
    const existingUTR = await db
      .collection("payments")
      .where("utr", "==", utr)
      .limit(1)
      .get();

    if (!existingUTR.empty) {
      return res.status(400).json({ error: "UTR already used" });
    }

    // 3️⃣ Update order (DO NOT CREATE NEW ORDER)
    await orderRef.update({
      utr,
      upiId: upi || null,
      paymentMethod: "manual-upi",
      paymentStatus: "pending_verification",
      status: "under_verification"
    });

    // 4️⃣ Create payment record
    await db.collection("payments").add({
      orderId,
      userId: res.locals.user.uid,
      method: "manual-upi",
      utr,
      reportedAmount: Number(amount) || null,
      amount: order.total,
      status: "pending_verification",
      createdAt: new Date()
    });

await db.collection("carts").doc(res.locals.user.uid).delete();

    return res.json({
      success: true,
      orderId,
      paymentStatus: "pending_verification"
    });

  } catch (err) {
    console.error("confirm-upi error:", err);
    return res.status(500).json({ error: "Failed to confirm UPI payment" });
  }
});




app.get("/signup", (req, res) => {
  res.render("signup");
});

app.get("/login", (req, res) => {
  res.render("login");
});

// Admin routes
app.get('/admin/products', requireAdmin, async (req, res) => {
  try {
    const snapshot = await db.collection("products").get();
    const products = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: "Failed to load products" });
  }
});
app.post('/admin/products', requireAdmin, async (req, res) => {
  try {
    const { name, category, price, description, imageURL, features, quantity } = req.body;

    const ref = await db.collection("products").add({
      name,
      category,
      price: Number(price),
      description,
      imageURL: imageURL || "placeholder.svg",
      features,
      quantity: Number(quantity),
      inStock: Number(quantity) > 0,
      createdAt: new Date()
    });

    res.json({ success: true, id: ref.id });
  } catch (err) {
    res.status(500).json({ error: "Failed to add product" });
  }
});
app.put('/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const { name, category, price, description, imageURL, features, quantity } = req.body;

    await db.collection("products").doc(req.params.id).update({
      name,
      category,
      price: Number(price),
      description,
      imageURL,
      features,
      quantity: Number(quantity),
      inStock: Number(quantity) > 0
    });

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to update product" });
  }
});
app.delete('/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    await db.collection("products").doc(req.params.id).delete();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete product" });
  }
});

  



app.get('/admin/orders', requireAdmin, async (req, res) => {
  const snapshot = await db
    .collection("orders")
    .orderBy("createdAt", "desc")
    .get();

  const orders = snapshot.docs.map(doc => doc.data());
  res.json(orders);
});


app.put('/admin/orders/:orderId/verify', requireAdmin, async (req, res) => {
  try {
    const { orderId } = req.params;

    // 1️⃣ Update order
    await db.collection("orders").doc(orderId).update({
      paymentStatus: "completed",
      status: "confirmed",
      verifiedAt: new Date()
    });

    // 2️⃣ Update payment
    const paymentSnap = await db
      .collection("payments")
      .where("orderId", "==", orderId)
      .limit(1)
      .get();

    if (!paymentSnap.empty) {
      await paymentSnap.docs[0].ref.update({
        status: "completed",
        verifiedBy: req.session.isAdmin ? "admin" : null,
        verifiedAt: new Date()
      });
    }

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to verify order" });
  }
});



app.get('/orders', async (req, res) => {
  try {
    const user = res.locals.user;

    if (!user) {
      return res.status(401).json({ error: 'Login required' });
    }

    const snapshot = await db
      .collection("orders")
      .where("userId", "==", user.uid)
      .orderBy("createdAt", "desc")
      .get();

    const orders = snapshot.docs.map(doc => doc.data());

    res.json({ orders });
  } catch (err) {
    console.error('Fetch orders error:', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});



app.get('/orders/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;

    const doc = await db.collection("orders").doc(orderId).get();
    if (!doc.exists) {
      return res.status(404).json({ error: "Order not found" });
    }

    res.json(doc.data());
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch order" });
  }
});


// Serve the main page
app.get('/', (req, res) => {
  // Render the EJS view (views/index.ejs)
  res.render('index', { port: PORT });
});
app.get('/admin', requireAdmin, (req, res) => {
  // Render the EJS view (views/admin.ejs)
  res.render('admin', { port: PORT });
});
// Render product page (EJS)
app.get('/product', (req, res) => {
  res.render('product', { port: PORT });
});

// Also render product view for links that use /products.html
app.get('/products.html', (req, res) => {
  res.render('product', { port: PORT });
});

// PCB manufacture page
app.get('/pcb-manufacture', (req, res) => {
  res.render('pcb-manufacture', { port: PORT });
});

app.get('/pcb-manufacture.html', (req, res) => {
  res.render('pcb-manufacture', { port: PORT });
});

// Checkout page (render EJS)
app.get('/checkout', (req, res) => {
  res.render('checkout', { port: PORT });
});
app.get('/admin-login', (req, res) => {
  res.render('admin-login', { port: PORT });
});

app.get('/checkout.html', (req, res) => {
  res.render('checkout', { port: PORT });
});
// Payment page (render EJS)
app.get('/payment', (req, res) => {
  res.render('payment', { port: PORT });
});

app.get('/payment.html', (req, res) => {
  res.render('payment', { port: PORT });
});

app.get('/upi-payment', (req, res) => {
  res.render('upi-payment', { port: PORT });
});

app.get('/upi-payment.html', (req, res) => {
  res.render('upi-payment', { port: PORT });
});

app.get('/order-placed', (req, res) => {
  const orderId = req.query.orderId || null;
  res.render('order-placed', { orderId });
});

app.get('/order-placed.html', (req, res) => {
  const orderId = req.query.orderId || null;
  res.render('order-placed', { orderId });
});

// Payment success page (rendered after verification)
app.get('/payment-success', (req, res) => {
  const orderId = req.query.orderId || null;
  res.render('payment-success', { orderId });
});

// UPI-specific payment success page (shown after manual UPI submit)
app.get('/upi-payment-success', (req, res) => {
  const orderId = req.query.orderId || null;
  const utr = req.query.utr || null;
  res.render('upi-payment-success', { orderId, utr });
});

app.get('/my-orders', (req, res) => {
  res.render('my-orders', { port: PORT });
});

app.get('/my-orders.html', (req, res) => {
  res.render('my-orders', { port: PORT });
});

// Contact Us page
app.get('/contact-us', (req, res) => {
  res.render('contact-us', { port: PORT });
});

// About page
app.get('/about', (req, res) => {
  res.render('about', { port: PORT });
});

// Debug route to inspect which index is being served
app.get('/__debug_index', (req, res) => {
  const viewPath = path.join(__dirname, 'views', 'index.ejs');
  // send raw template and rendered output
  fs.readFile(viewPath, 'utf8', (err, raw) => {
    if (err) return res.status(500).send('Cannot read index.ejs: ' + err.message);
    ejs.renderFile(viewPath, { port: PORT }, (err2, rendered) => {
      if (err2) return res.status(500).send('EJS render error: ' + err2.message + '\n\nRaw:\n' + raw);
      res.set('Content-Type', 'text/plain');
      res.send('--- Rendered HTML ---\n' + rendered.substring(0, 4000) + '\n\n--- Raw Template (first 4000 chars) ---\n' + raw.substring(0, 4000));
    });
  });
});
app.get('/admin-logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error(err);
      return res.redirect('/admin');
    }
    res.clearCookie('connect.sid'); // optional but good
    res.redirect('/admin-login');
  });
});

// Start server
const server = app.listen(PORT, function() {
  // Use the actual bound port (useful if PORT was 0 or assigned dynamically)
  const addr = this.address && this.address();
  const actualPort = (addr && addr.port) || PORT;
  console.log(`Server is running on port ${actualPort}`);
});

// Sync cart endpoint: client sends cart and server writes it to server-side cart.json

// Admin login POST route
app.post('/admin-login', (req, res) => {
  const { username, password } = req.body;

  if (username === ADMIN_USER && password === ADMIN_PASS) {
    req.session.isAdmin = true;
    return res.redirect('/admin');
  }

  res.render('admin-login', {
    errorMessage: 'Invalid username or password'
  });
});


// Delete an order (admin)
app.delete('/admin/orders/:orderId', requireAdmin, async (req, res) => {
  try {
    const { orderId } = req.params;

    await db.collection("orders").doc(orderId).delete();

    res.json({ success: true, message: "Order deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete order" });
  }
});

