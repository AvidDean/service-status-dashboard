const express = require("express");
const Service = require("../models/Service");
const requireAdmin = require("../middleware/requireAdmin");
const { validateCreate, validateUpdate } = require("../middleware/validateService");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const services = await Service.find().sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: services.length, data: services });
  } catch (error) { next(error); }
});

router.get("/:id", async (req, res, next) => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) return res.status(404).json({ success: false, message: "Service not found" });
    res.status(200).json({ success: true, data: service });
  } catch (error) { next(error); }
});

router.post("/", requireAdmin, validateCreate, async (req, res, next) => {
  try {
    const service = await Service.create(req.validatedService);
    res.status(201).json({ success: true, message: "Service created successfully", data: service });
  } catch (error) { next(error); }
});

router.put("/:id", requireAdmin, validateUpdate, async (req, res, next) => {
  try {
    const service = await Service.findByIdAndUpdate(req.params.id, req.validatedService, {
      new: true, runValidators: true
    });
    if (!service) return res.status(404).json({ success: false, message: "Service not found" });
    res.status(200).json({ success: true, message: "Service updated successfully", data: service });
  } catch (error) { next(error); }
});

router.delete("/:id", requireAdmin, async (req, res, next) => {
  try {
    const service = await Service.findByIdAndDelete(req.params.id);
    if (!service) return res.status(404).json({ success: false, message: "Service not found" });
    res.status(200).json({ success: true, message: "Service deleted successfully" });
  } catch (error) { next(error); }
});

module.exports = router;
