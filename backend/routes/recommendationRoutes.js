/**
 * Recommendation routes — generate and manage recommendations.
 * Implements cross-domain influence logic matching the Python engine's algorithm
 * directly in Node.js (no Python dependency required at runtime).
 */

const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const User = require('../models/User');
const Recommendation = require('../models/Recommendation');
const { asyncHandler } = require('../middleware/errorHandler');
const { auth, optionalAuth } = require('../middleware/auth');

// ── Cross-domain influence matrix ────────────────────────
// Defines how behaviour in one category influences another.
const INFLUENCE_MATRIX = {
  Groceries:        { 'Food Delivery': 0.3,  'E-commerce': 0.1,  'Bus Tickets': 0.05, 'Flight Bookings': 0.01 },
  'Food Delivery':  { Groceries: 0.3,        'E-commerce': 0.2,  'Bus Tickets': 0.1,  'Flight Bookings': 0.05 },
  'E-commerce':     { Groceries: 0.1,        'Food Delivery': 0.2, 'Bus Tickets': 0.15, 'Flight Bookings': 0.2 },
  'Bus Tickets':    { Groceries: 0.05,       'Food Delivery': 0.1, 'E-commerce': 0.15,  'Flight Bookings': 0.3 },
  'Flight Bookings':{ Groceries: 0.01,       'Food Delivery': 0.05,'E-commerce': 0.2,   'Bus Tickets': 0.3 },
};

/**
 * Calculates a recommendation score for a product given user preferences.
 */
function calculateScore(product, userPrefs, crossInfluences) {
  let score = 0.5; // Base score

  // Price range match bonus
  if (userPrefs?.priceRange) {
    const { min = 0, max = Infinity } = userPrefs.priceRange;
    if (product.price >= min && product.price <= max) {
      score += 0.2;
    }
  }

  // High rating bonus
  if (product.rating >= 4.0) score += 0.15;

  // Discount bonus
  if (product.originalPrice && product.price < product.originalPrice) {
    const discount = (product.originalPrice - product.price) / product.originalPrice;
    score += discount * 0.1; // Up to +0.1 for 100% discount
  }

  // Cross-domain influence bonus
  if (crossInfluences && crossInfluences[product.category]) {
    score += crossInfluences[product.category] * 0.2;
  }

  // Popularity bonus (based on reviews)
  if (product.reviews > 5000) score += 0.05;

  return Math.min(score, 1.0);
}

/**
 * Build cross-domain influence map from user's search history.
 */
function buildCrossInfluences(searchHistory) {
  if (!searchHistory || searchHistory.length === 0) return {};

  // Count searches per category
  const categoryCounts = {};
  searchHistory.forEach((s) => {
    const cat = s.category;
    if (cat && cat !== 'all') {
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    }
  });

  // Determine primary category
  const primaryCategory = Object.keys(categoryCounts).reduce(
    (a, b) => (categoryCounts[a] >= categoryCounts[b] ? a : b),
    Object.keys(categoryCounts)[0]
  );

  if (!primaryCategory || !INFLUENCE_MATRIX[primaryCategory]) return {};

  return INFLUENCE_MATRIX[primaryCategory];
}

// ────────────────────────────────────────────
// GET /api/recommendations  — public recommendations (no auth)
// Returns top products per category with scores
// ────────────────────────────────────────────
router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const allCategories = Object.keys(INFLUENCE_MATRIX);
    const userPrefs = req.user?.preferences || { priceRange: { min: 0, max: 999999 } };
    const crossInfluences = req.user
      ? buildCrossInfluences(req.user.searchHistory)
      : {};

    const recommendations = {};

    for (const category of allCategories) {
      const products = await Product.find({ category }).limit(10);
      const scored = products
        .map((p) => ({
          product: p,
          score: calculateScore(p, userPrefs, crossInfluences),
          reason: crossInfluences[category]
            ? `Influenced by your ${Object.keys(crossInfluences).find((k) => INFLUENCE_MATRIX[k]?.[category])} activity`
            : 'Popular in this category',
          crossDomainInfluence: crossInfluences[category]
            ? [{ fromCategory: Object.keys(crossInfluences).find((k) => INFLUENCE_MATRIX[k]?.[category]) || 'General', influence: crossInfluences[category] }]
            : [],
        }))
        .sort((a, b) => b.score - a.score);

      recommendations[category] = scored;
    }

    res.json({
      success: true,
      userId: req.user?._id || 'guest',
      data: recommendations,
    });
  })
);

// ────────────────────────────────────────────
// GET /api/recommendations/:category  — per-category
// ────────────────────────────────────────────
router.get(
  '/:category',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { category } = req.params;
    const userPrefs = req.user?.preferences || { priceRange: { min: 0, max: 999999 } };
    const crossInfluences = req.user
      ? buildCrossInfluences(req.user.searchHistory)
      : {};

    const products = await Product.find({ category }).limit(20);

    const scored = products
      .map((p) => ({
        product: p,
        score: calculateScore(p, userPrefs, crossInfluences),
        reason: crossInfluences[category]
          ? 'Cross-domain recommendation'
          : 'Top rated in this category',
      }))
      .sort((a, b) => b.score - a.score);

    res.json({
      success: true,
      category,
      data: scored,
    });
  })
);

// ────────────────────────────────────────────
// POST /api/recommendations/interaction  — track user interaction
// Body: { productId, action: 'viewed' | 'clicked' | 'purchased' }
// ────────────────────────────────────────────
router.post(
  '/interaction',
  auth,
  asyncHandler(async (req, res) => {
    const { productId, action } = req.body;

    if (!productId || !action) {
      return res.status(400).json({ success: false, error: 'productId and action are required' });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    // Upsert recommendation interaction record
    let rec = await Recommendation.findOne({
      userId: req.user._id,
      productId,
    });

    if (!rec) {
      rec = new Recommendation({
        userId: req.user._id,
        productId,
        category: product.category,
        score: 0.5,
        reason: 'User interaction',
        userInteraction: { viewed: false, clicked: false, purchased: false },
      });
    }

    if (action === 'viewed') rec.userInteraction.viewed = true;
    if (action === 'clicked') rec.userInteraction.clicked = true;
    if (action === 'purchased') rec.userInteraction.purchased = true;

    await rec.save();

    res.json({ success: true, data: rec });
  })
);

// ────────────────────────────────────────────
// GET /api/recommendations/cross-domain/influence
// Shows the influence matrix for the authenticated user
// ────────────────────────────────────────────
router.get(
  '/cross-domain/influence',
  auth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    const crossInfluences = buildCrossInfluences(user.searchHistory);

    // Build analysis
    const categoryCounts = {};
    (user.searchHistory || []).forEach((s) => {
      const cat = s.category;
      if (cat && cat !== 'all') {
        categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      }
    });

    res.json({
      success: true,
      data: {
        totalSearches: user.searchHistory?.length || 0,
        categoryDistribution: categoryCounts,
        crossDomainInfluences: crossInfluences,
        influenceMatrix: INFLUENCE_MATRIX,
      },
    });
  })
);

module.exports = router;
