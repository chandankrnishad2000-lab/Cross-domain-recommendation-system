require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const { errorHandler } = require('./middleware/errorHandler');

// Route imports
const userRoutes = require('./routes/userRoutes');
const productRoutes = require('./routes/productRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');

const app = express();

// ── Middleware ────────────────────────────────────────────
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logger (dev only)
if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`${req.method} ${req.originalUrl}`);
    next();
  });
}

// ── Routes ───────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'Server is running',
    timestamp: new Date(),
    version: '1.0.0',
    endpoints: {
      health: 'GET /api/health',
      categories: 'GET /api/categories',
      products: 'GET /api/products',
      productById: 'GET /api/products/:id',
      search: 'POST /api/products/search',
      recommendations: 'GET /api/recommendations',
      recommendationsByCategory: 'GET /api/recommendations/:category',
      register: 'POST /api/users/register',
      login: 'POST /api/users/login',
      profile: 'GET /api/users/profile',
      preferences: 'PUT /api/users/preferences',
      history: 'GET /api/users/history',
      savedItems: 'GET /api/users/saved-items',
      interaction: 'POST /api/recommendations/interaction',
      crossDomainInfluence: 'GET /api/recommendations/cross-domain/influence',
    },
  });
});

// Mount route modules
app.use('/api/users', userRoutes);
app.use('/api/products', productRoutes);
app.use('/api/recommendations', recommendationRoutes);

// Categories shortcut (also available via /api/products/categories)
const { categories: categoryData } = require('./data/seedData');
const Product = require('./models/Product');
app.get('/api/categories', async (req, res) => {
  try {
    const enriched = await Promise.all(
      categoryData.map(async (cat) => {
        const count = await Product.countDocuments({ category: cat.name });
        return { ...cat, productCount: count };
      })
    );
    res.json({ success: true, data: enriched });
  } catch (err) {
    // Fallback without product counts if DB is not connected
    res.json({ success: true, data: categoryData });
  }
});

// ── Error handling ───────────────────────────────────────
app.use(errorHandler);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// ── Start Server ─────────────────────────────────────────
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  // Connect to MongoDB
  await connectDB();

  app.listen(PORT, () => {
    console.log(`\n🚀 RecommendHub Backend running on http://localhost:${PORT}`);
    console.log(`📋 API Health: http://localhost:${PORT}/api/health`);
    console.log(`📦 Products:   http://localhost:${PORT}/api/products`);
    console.log(`🎯 Recommend:  http://localhost:${PORT}/api/recommendations\n`);
  });
};

startServer();
