// Supabase -> Project Settings -> API. The publishable (anon) key is safe to publish:
// the rules in supabase/setup.sql stop visitors from changing anything.
// Leave both empty to run in preview mode (sample pieces, saved only in this browser).
window.HP_CONFIG = {
  supabaseUrl: "https://iuugldxfkgexsjbbtkxe.supabase.co",
  supabaseKey: "sb_publishable_-485ei_a_618HdVhyZnk3Q_-B1alTWF",
  bucket: "shop-images",
  // Header price band: % added to world spot price for Indian import duty (GST is added at billing).
  marketPremium: 6
};
