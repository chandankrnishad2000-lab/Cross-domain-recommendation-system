/**
 * Product routes — list, search, filter, and get details.
 * Also provides the categories endpoint.
 */

const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const User = require('../models/User');
const { asyncHandler } = require('../middleware/errorHandler');
const { optionalAuth } = require('../middleware/auth');
const { categories } = require('../data/seedData');

// ────────────────────────────────────────────
// GET /api/categories
// ────────────────────────────────────────────
router.get(
  '/categories',
  asyncHandler(async (req, res) => {
    // Enrich with product count from the database
    const enriched = await Promise.all(
      categories.map(async (cat) => {
        const count = await Product.countDocuments({ category: cat.name });
        return { ...cat, productCount: count };
      })
    );
    res.json({ success: true, data: enriched });
  })
);

// ────────────────────────────────────────────
// GET /api/products  — list all or filter
// Query params: category, minPrice, maxPrice, minRating, sort, page, limit
// ────────────────────────────────────────────
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { category, minPrice, maxPrice, minRating, sort, page = 1, limit = 20 } = req.query;

    const filter = {};
    if (category) filter.category = category;
    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.$gte = Number(minPrice);
      if (maxPrice) filter.price.$lte = Number(maxPrice);
    }
    if (minRating) filter.rating = { $gte: Number(minRating) };

    // Sort options
    let sortObj = { createdAt: -1 };
    if (sort === 'price_asc') sortObj = { price: 1 };
    if (sort === 'price_desc') sortObj = { price: -1 };
    if (sort === 'rating') sortObj = { rating: -1 };
    if (sort === 'reviews') sortObj = { reviews: -1 };

    const skip = (Number(page) - 1) * Number(limit);
    const [products, total] = await Promise.all([
      Product.find(filter).sort(sortObj).skip(skip).limit(Number(limit)),
      Product.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: products,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      },
    });
  })
);

// ────────────────────────────────────────────
// GET /api/products/:id  — single product
// ────────────────────────────────────────────
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }
    res.json({ success: true, data: product });
  })
);

// ────────────────────────────────────────────
// POST /api/search  — search products
// Logs search to user history if authenticated
// ────────────────────────────────────────────
router.post(
  '/search',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { query, category } = req.body;

    if (!query) {
      return res.status(400).json({ success: false, error: 'Search query is required' });
    }

    // Build text search filter
    const filter = {
      $or: [
        { name: { $regex: query, $options: 'i' } },
        { description: { $regex: query, $options: 'i' } },
      ],
    };
    if (category && category !== 'all') {
      filter.category = category;
    }

    const results = await Product.find(filter).sort({ rating: -1 }).limit(50);

    // Save search to user history if logged in
    if (req.user) {
      await User.findByIdAndUpdate(req.user._id, {
        $push: {
          searchHistory: {
            query,
            category: category || 'all',
            timestamp: new Date(),
          },
        },
      });
    }

    res.json({
      success: true,
      query,
      category: category || 'all',
      data: results,
      totalResults: results.length,
    });
  })
);

module.exports = router;
