// DELETE /api/v1/users/:id - Permanently remove user account & linked app records
router.delete("/:id", async (req, res) => {
  try {
    const email = req.query.email || req.body?.email || "";
    const role = req.query.role || req.body?.role || "";
    const result = await cascadeDeleteUserAccount({
      userId: req.params.id,
      id: req.params.id,
      email,
      role,
    });

    if (!result.deleted) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User account and associated app records permanently removed.",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Delete user error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete user account.",
    });
  }
});