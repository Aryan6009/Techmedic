// server.js
// Load environment variables from .env if present
const ADMIN_USER = 'thedreamstore@admin';
const ADMIN_PASS = 'creationmbd@7579';
require('dotenv').config();
const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const fs = require('fs');
const session = require('express-session');

const app = express();
const PORT = process.env.PORT || 3000;

const admin = require("./firebaseAdmin");
const cookieParser = require("cookie-parser");

app.use(cookieParser());
app.use(express.json());

app.use(async (req, res, next) => {
  res.locals.user = null;

  try {
    const token = req.cookies?.token;
    if (token) {
      const decoded = await admin.auth().verifyIdToken(token);
      res.locals.user = decoded;
    }
  } catch (err) {
    res.locals.user = null;
  }

  next();
});


app.post("/sessionLogin", async (req, res) => {
  const { token } = req.body;

  try {
    const decoded = await admin.auth().verifyIdToken(token);

    res.cookie("token", token, {
      httpOnly: true,
      secure: false, // true in production with HTTPS
      sameSite: "lax"
    });

    res.status(200).json({ success: true });
  } catch (err) {
    res.status(401).json({ error: "Unauthorized" });
  }
});


// For debugging: import ejs to render files manually
const ejs = require('ejs');

// View engine (EJS)
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
  secret: 'techmedic-secret-key',
  resave: false,
  saveUninitialized: false
}));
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
const PRODUCTS_FILE = 'data/products.json';
const CART_FILE = 'data/cart.json';
const ORDERS_FILE = 'data/orders.json';
const CUSTOMERS_FILE = 'data/customers.json';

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

initializeFile(PRODUCTS_FILE, [
  {
    id: 1,
    name: "4440 IC",
    category: "Audio IC",
    price: 400,
    description: "High-quality audio amplifier IC",
    imageURL: "placeholder.svg",
    features: "Audio IC, H-plus, 14 Pins",
    quantity: 10,
    inStock: true
  },
  {
    id: 2,
    name: "555 IC",
    category: "Timer IC",
    price: 300,
    description: "Versatile timer IC for various applications",
    imageURL: "placeholder.svg",
    features: "Timer IC, B-plus, 8 Pins",
    quantity: 8,
    inStock: true
  }
]);
initializeFile(CART_FILE);
initializeFile(ORDERS_FILE);
initializeFile(CUSTOMERS_FILE);

// Helper functions to read/write data
const readData = (filePath) => {
  try {
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error reading ${filePath}:`, error);
    return [];
  }
};

const writeData = (filePath, data) => {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error(`Error writing to ${filePath}:`, error);
    return false;
  }
};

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
  // Clear Firebase auth cookie
  res.clearCookie('token');

  // Optional: destroy admin session if any
  if (req.session) {
    req.session.destroy(() => {
      res.redirect('/');
    });
  } else {
    res.redirect('/');
  }
});

// Products
app.get('/products', (req, res) => {
  const products = readData(PRODUCTS_FILE);
  res.json(products);
});
app.get('/terms', (req, res) => {
  res.render('terms');

});
app.get('/products/:id', (req, res) => {
  const products = readData(PRODUCTS_FILE);
  const product = products.find(p => p.id === parseInt(req.params.id));
  
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  
  res.json(product);
});

// Cart
app.get('/cart', (req, res) => {
  const cart = readData(CART_FILE);
  // If the client prefers HTML (a browser), render the cart page view.
  if (req.accepts && req.accepts('html')) {
    return res.render('cart', { port: PORT });
  }
  // Otherwise respond with JSON (API client)
  res.json(cart);
});

// Alias for convenience (links that use cart.html)
app.get('/cart.html', (req, res) => {
  return res.render('cart', { port: PORT });
});

app.post('/cart', (req, res) => {
  const { productId, quantity } = req.body;
  const products = readData(PRODUCTS_FILE);
  const cart = readData(CART_FILE);
  
  const product = products.find(p => p.id === parseInt(productId));
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  
  // Verify requested quantity is available
  const qtyRequested = Math.max(1, parseInt(quantity) || 1);
  if (typeof product.quantity === 'number' && product.quantity < qtyRequested) {
    return res.status(400).json({ error: 'Requested quantity not available' });
  }

  // Check if product already in cart
  const existingItem = cart.find(item => item.productId === parseInt(productId));
  if (existingItem) {
    existingItem.quantity += qtyRequested;
    // Prevent exceeding availability on server-side cart
    if (typeof product.quantity === 'number' && existingItem.quantity > product.quantity) {
      existingItem.quantity = product.quantity;
    }
  } else {
    cart.push({
      productId: parseInt(productId),
      name: product.name,
      price: product.price,
      quantity: qtyRequested
    });
  }
  
  if (writeData(CART_FILE, cart)) {
    res.json({ success: true, cart });
  } else {
    res.status(500).json({ error: 'Failed to update cart' });
  }
});

app.delete('/cart/:productId', (req, res) => {
  const cart = readData(CART_FILE);
  const updatedCart = cart.filter(item => item.productId !== parseInt(req.params.productId));
  
  if (writeData(CART_FILE, updatedCart)) {
    res.json({ success: true, cart: updatedCart });
  } else {
    res.status(500).json({ error: 'Failed to remove item from cart' });
  }
});

// Checkout
app.post('/checkout', (req, res) => {
  const { customerInfo } = req.body;
  const cart = readData(CART_FILE);
  
  if (cart.length === 0) {
    return res.status(400).json({ error: 'Cart is empty' });
  }
  
  // Save customer info
  const customers = readData(CUSTOMERS_FILE);
  customers.push(customerInfo);
  writeData(CUSTOMERS_FILE, customers);
  
  res.json({ success: true, message: 'Checkout successful' });
});

// Payment
app.post('/payment', (req, res) => {
  const { paymentMethod, orderDetails, cart: clientCart } = req.body;
  // Prefer a client-provided cart (checkout page can send localStorage cart). Fallback to server-side cart.json
  const cart = (Array.isArray(clientCart) && clientCart.length > 0) ? clientCart : readData(CART_FILE);
  
  if (!cart || cart.length === 0) {
    return res.status(400).json({ error: 'Cart is empty' });
  }
  
  // Before creating order, verify stock and decrement product quantities
  const productsData = readData(PRODUCTS_FILE);
  const insufficient = [];

  // Build normalized cart representation
  const normalizedCart = Array.isArray(cart) ? cart.map(item => ({
    id: item.id || item.productId,
    name: item.name,
    price: Number(item.price) || 0,
    quantity: Number(item.quantity) || 1
  })) : [];

  normalizedCart.forEach(ci => {
    const p = productsData.find(pp => pp.id === Number(ci.id));
    if (!p) {
      insufficient.push({ id: ci.id, reason: 'Product not found' });
      return;
    }

    const available = typeof p.quantity === 'number' ? p.quantity : (p.inStock ? 1 : 0);
    if (ci.quantity > available) {
      insufficient.push({ id: ci.id, name: p.name, available, requested: ci.quantity });
    }
  });

  if (insufficient.length > 0) {
    return res.status(400).json({ error: 'Insufficient stock', details: insufficient });
  }

  // decrement stock for each item now (persist changes)
  normalizedCart.forEach(ci => {
    const pIndex = productsData.findIndex(pp => pp.id === Number(ci.id));
    if (pIndex !== -1) {
      const p = productsData[pIndex];
      if (typeof p.quantity === 'number') {
        p.quantity = Math.max(0, Number(p.quantity) - Number(ci.quantity));
        p.inStock = p.quantity > 0;
      } else if (p.inStock) {
        // if no quantity is maintained but inStock true, flip to false when purchased
        p.inStock = false;
      }
      productsData[pIndex] = p;
    }
  });

  // save updated products
  writeData(PRODUCTS_FILE, productsData);

  // Create order
  const orders = readData(ORDERS_FILE);
  const orderId = 'ORD-' + Date.now();
  
  const totals = computeTotals(cart);

  const order = {
    orderId,
    customerInfo: orderDetails.customerInfo,
    products: cart,
    subtotal: totals.subtotal,
    shipping: totals.shipping,
    total: totals.total,
    paymentMethod,
    paymentStatus: 'completed',
    date: new Date().toISOString(),
    status: 'confirmed'
  };
  
  orders.push(order);
  writeData(ORDERS_FILE, orders);
  
  // Clear cart
  writeData(CART_FILE, []);

  res.json({ 
    success: true, 
    message: 'Payment successful', 
    orderId 
  });
});

app.post('/confirm-upi', async (req, res) => {
  try {
    // Accept any payload from client. Try multiple keys for cart to be flexible with frontend.
    const { utr, upi, amount, customer } = req.body || {};
    const body = req.body || {};

    const possibleCarts = [
      body.cart,
      body.clientCart,
      body.client_cart,
      (body.payload && body.payload.cart),
      (body.order && body.order.cart)
    ];

    let clientCartArray = [];
    for (const c of possibleCarts) {
      if (Array.isArray(c) && c.length > 0) {
        clientCartArray = c;
        break;
      }
    }

    // Fallback to server-side cart.json if no cart provided by client
    if (!Array.isArray(clientCartArray) || clientCartArray.length === 0) {
      clientCartArray = readData(CART_FILE) || [];
    }

    const normalizedCart = Array.isArray(clientCartArray)
      ? clientCartArray.map(item => ({
          id: item && (item.id || item.productId) ? (item.id || item.productId) : undefined,
          name: item && (item.name || item.productName) ? (item.name || item.productName) : (item && item.title) || 'Item',
          price: Number(item && (item.price || item.unitPrice || item.rate)) || 0,
          quantity: Number(item && (item.quantity || item.qty || item.count)) || 1
        }))
      : [];

    // Validate availability and decrement product quantities before recording the order
    const productsData2 = readData(PRODUCTS_FILE);
    const insufficient2 = [];
    normalizedCart.forEach(ci => {
      const p = productsData2.find(pp => pp.id === Number(ci.id));
      if (!p) {
        insufficient2.push({ id: ci.id, reason: 'Product not found' });
        return;
      }
      const available = typeof p.quantity === 'number' ? p.quantity : (p.inStock ? 1 : 0);
      if (ci.quantity > available) {
        insufficient2.push({ id: ci.id, name: p.name, available, requested: ci.quantity });
      }
    });

    if (insufficient2.length > 0) {
      return res.status(400).json({ error: 'Insufficient stock', details: insufficient2 });
    }

    normalizedCart.forEach(ci => {
      const pIndex = productsData2.findIndex(pp => pp.id === Number(ci.id));
      if (pIndex !== -1) {
        const p = productsData2[pIndex];
        if (typeof p.quantity === 'number') {
          p.quantity = Math.max(0, Number(p.quantity) - Number(ci.quantity));
          p.inStock = p.quantity > 0;
        } else if (p.inStock) {
          p.inStock = false;
        }
        productsData2[pIndex] = p;
      }
    });

    writeData(PRODUCTS_FILE, productsData2);

    const totals = computeTotals(normalizedCart);
    const orderId = 'ORD-' + Date.now();

    const orders = readData(ORDERS_FILE);
    const orderRecord = {
      orderId,
      utr: typeof utr === 'string' ? utr.trim() : (utr || ''),
      upiId: typeof upi === 'string' ? upi.trim() : null,
      reportedAmount: typeof amount === 'number' ? amount : Number(amount) || totals.total,
      customerInfo: customer || null,
      products: normalizedCart,
      subtotal: totals.subtotal,
      shipping: totals.shipping,
      total: totals.total,
      paymentMethod: 'manual-upi',
      // Start as pending verification — admin must confirm
      paymentStatus: 'pending_verification',
      status: 'under_verification',
      date: new Date().toISOString()
    };

    orders.push(orderRecord);
    if (!writeData(ORDERS_FILE, orders)) {
      return res.status(500).json({ error: 'Failed to save order' });
    }

    // Clear server-side cart placeholder to mimic checkout flow
    writeData(CART_FILE, []);

    // For browser/form submissions, redirect to the UPI-specific success page that notes pending verification.
    const acceptHeader = req.headers && req.headers.accept ? String(req.headers.accept) : '';
    if (acceptHeader.includes('text/html')) {
      return res.redirect(`/upi-payment-success?orderId=${encodeURIComponent(orderId)}&utr=${encodeURIComponent(orderRecord.utr || '')}`);
    }

    // For API clients, return JSON success response with order details (pending verification)
    return res.json({ success: true, orderId, paymentStatus: orderRecord.paymentStatus });
  } catch (error) {
    console.error('Error processing manual UPI confirmation:', error);
    res.status(500).json({ error: 'Failed to process payment confirmation' });
  }
});

app.get("/signup", (req, res) => {
  res.render("signup");
});

app.get("/login", (req, res) => {
  res.render("login");
});

// Admin routes
app.get('/admin/products', requireAdmin, (req, res) => {
  const products = readData(PRODUCTS_FILE);
  res.json(products);
});

app.post('/admin/products', requireAdmin, (req, res) => {
 const { name, category, price, description, imageURL, features, inStock, quantity } = req.body;
  console.log("IMAGE-URL-RECIEVED:",imageURL);
  const products = readData(PRODUCTS_FILE);
  
  const newId = products.length > 0 ? Math.max(...products.map(p => p.id)) + 1 : 1;
  
  const newProduct = {
    id: newId,
    name,
    category,
    price: parseFloat(price),
    description,
    imageURL: imageURL || 'placeholder.svg',
    features,
    quantity: Number.isFinite(Number(quantity)) ? Math.max(0, parseInt(quantity)) : (toBoolean(inStock, true) ? 1 : 0),
    inStock: (Number.isFinite(Number(quantity)) ? Number(quantity) > 0 : toBoolean(inStock, true))
  };
  
  products.push(newProduct);
  
  if (writeData(PRODUCTS_FILE, products)) {
    res.json({ success: true, product: newProduct });
  } else {
    res.status(500).json({ error: 'Failed to add product' });
  }
});

app.put('/admin/products/:id', requireAdmin, (req, res) => {
  const productId = parseInt(req.params.id);
  const { name, category, price, description, imageURL, features, inStock, quantity } = req.body;
  const products = readData(PRODUCTS_FILE);
  
  const productIndex = products.findIndex(p => p.id === productId);
  if (productIndex === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  
  products[productIndex] = {
    ...products[productIndex],
    name,
    category,
    price: parseFloat(price),
    description,
    imageURL: imageURL || 'placeholder.svg',
    features,
    quantity: Number.isFinite(Number(quantity)) ? Math.max(0, parseInt(quantity)) : products[productIndex].quantity,
    inStock: (Number.isFinite(Number(quantity)) ? (Number(quantity) > 0) : toBoolean(inStock, products[productIndex].inStock !== undefined ? products[productIndex].inStock : true))
  };
  
  if (writeData(PRODUCTS_FILE, products)) {
    res.json({ success: true, product: products[productIndex] });
  } else {
    res.status(500).json({ error: 'Failed to update product' });
  }
});

app.delete('/admin/products/:id', requireAdmin, (req, res) => {
  const productId = parseInt(req.params.id);
  const products = readData(PRODUCTS_FILE);
  
  const updatedProducts = products.filter(p => p.id !== productId);
  
  if (writeData(PRODUCTS_FILE, updatedProducts)) {
    res.json({ success: true, message: 'Product deleted successfully' });
  } else {
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

app.get('/admin/orders', requireAdmin, (req, res) => {
  const orders = readData(ORDERS_FILE);
  res.json(orders);
});

app.put('/admin/orders/:orderId/verify', requireAdmin,(req, res) => {
  const { orderId } = req.params;
  const orders = readData(ORDERS_FILE);

  const index = orders.findIndex(order => {
    const id = order.orderId || order.id || '';
    return String(id) === String(orderId);
  });

  if (index === -1) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const updatedOrder = {
    ...orders[index],
    paymentStatus: 'completed',
    status: 'confirmed',
    verifiedAt: new Date().toISOString()
  };

  orders[index] = updatedOrder;

  if (!writeData(ORDERS_FILE, orders)) {
    return res.status(500).json({ error: 'Failed to update order' });
  }

  res.json({ success: true, order: updatedOrder });
});

app.get('/orders', (req, res) => {
  const email = (req.query.email || '').toString().trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  const orders = readData(ORDERS_FILE);
  const matchingOrders = orders
    .filter(order => {
      const orderEmail = order && order.customerInfo && order.customerInfo.email
        ? String(order.customerInfo.email).trim().toLowerCase()
        : '';
      return orderEmail === email;
    })
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  return res.json({ orders: matchingOrders });
});

app.get('/orders/:orderId', (req, res) => {
  const { orderId } = req.params;
  const orders = readData(ORDERS_FILE);
  const order = orders.find(o => o.orderId === orderId || o.id === orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  res.json(order);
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
app.post('/sync-cart', (req, res) => {
  const { cart } = req.body;
  if (!Array.isArray(cart)) return res.status(400).json({ error: 'Cart must be an array' });
  if (!writeData(CART_FILE, cart)) return res.status(500).json({ error: 'Failed to sync cart' });
  res.json({ success: true });
});

// Admin login POST route
app.post('/admin-login', (req, res) => {
  const { username, password } = req.body;
  const ADMIN_USER = 'thedreamstore@admin';
  const ADMIN_PASS = 'creationmbd@7579';
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    req.session.isAdmin = true;
    return res.redirect('/admin');
  }
  res.render('admin-login', { errorMessage: 'Invalid username or password.' });
});

// Delete an order (admin)
app.delete('/admin/orders/:orderId', requireAdmin, (req, res) => {
  const { orderId } = req.params;
  const orders = readData(ORDERS_FILE);

  const index = orders.findIndex(order => {
    const id = order.orderId || order.id || '';
    return String(id) === String(orderId);
  });

  if (index === -1) {
    return res.status(404).json({ error: 'Order not found' });
  }

  // Remove the order
  orders.splice(index, 1);

  if (!writeData(ORDERS_FILE, orders)) {
    return res.status(500).json({ error: 'Failed to delete order' });
  }

  return res.json({ success: true, message: 'Order deleted' });

});
