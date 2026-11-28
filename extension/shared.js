/* The classic scripts above publish these globals. This used to be an inline
   <script> in index.html; extension pages under Manifest V3 are not allowed to
   run inline scripts, so it lives in its own file here. */
globalThis.KoiShared = { THEME, KOI_SHAPE, WaterGL };
