/**
 * User routes — registration, login, profile, preferences, search history.
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { JWT_SECRET } = require('../middleware/auth');

// ────────────────────────────────────────────
// POST /api/users/register
// ────────────────────────────────────────────
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, error: 'Name, email, and password are required' });
    }

    // Check if user exists
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ success: false, error: 'Email already registered' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      preferences: { categories: [], priceRange: { min: 0, max: 100000 } },
    });

    const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        preferences: user.preferences,
        token,
      },
    });
  })
);

// ────────────────────────────────────────────
// POST /api/users/login
// ────────────────────────────────────────────
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user._id }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        preferences: user.preferences,
        token,
      },
    });
  })
);

// ────────────────────────────────────────────
// GET /api/users/profile  (auth required)
// ────────────────────────────────────────────
router.get(
  '/profile',
  auth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('-password');
    res.json({ success: true, data: user });
  })
);

// ────────────────────────────────────────────
// PUT /api/users/preferences  (auth required)
// ────────────────────────────────────────────
router.put(
  '/preferences',
  auth,
  asyncHandler(async (req, res) => {
    const { categories, priceRange } = req.body;

    const user = await User.findById(req.user._id);
    if (categories) user.preferences.categories = categories;
    if (priceRange) user.preferences.priceRange = priceRange;
    await user.save();

    res.json({ success: true, data: user.preferences });
  })
);

// ────────────────────────────────────────────
// GET /api/users/history  (auth required)
// ────────────────────────────────────────────
router.get(
  '/history',
  auth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('searchHistory');
    res.json({ success: true, data: user.searchHistory });
  })
);

// ────────────────────────────────────────────
// POST /api/users/saved-items  (auth required)
// ────────────────────────────────────────────
router.post(
  '/saved-items',
  auth,
  asyncHandler(async (req, res) => {
    const { productId, category, platform } = req.body;

    const user = await User.findById(req.user._id);
    user.savedItems.push({ productId, category, platform });
    await user.save();

    res.json({ success: true, data: user.savedItems });
  })
);

// ────────────────────────────────────────────
// GET /api/users/saved-items  (auth required)
// ────────────────────────────────────────────
router.get(
  '/saved-items',
  auth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('savedItems');
    res.json({ success: true, data: user.savedItems });
  })
);

// ────────────────────────────────────────────
// DELETE /api/users/saved-items/:itemId  (auth required)
// ────────────────────────────────────────────
router.delete(
  '/saved-items/:itemId',
  auth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    user.savedItems = user.savedItems.filter(
      (item) => item._id.toString() !== req.params.itemId
    );
    await user.save();
    res.json({ success: true, data: user.savedItems });
  })
);

module.exports = router;
