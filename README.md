# OpenFACADES Demo

Interactive globe, Mapillary street views, detected facades and visually inferred building attributes.

Website: https://seshing.github.io/OpenFACADES-demo/
Project: https://github.com/seshing/OpenFACADES

## Update

Copy the updated contents of `OpenFACADES/demo/dist/` into this repository, then commit and push to `main`. GitHub Pages publishes the static files from the repository root. Keep `.nojekyll`.

Only precomputed results are displayed. Building attributes, ages and floor counts are visual estimates. Street-view image credits and source links appear in the viewer.

The page shows WebP copies placed beside the original PNG/JPG images (`cwebp -q 82`) and falls back to an original when its copy is missing. Create copies for newly added images the same way. Cities without ready panoramas are not listed.

API keys, local processing scripts and caches are not included.


## Experimental 3D building preview

Local experiments are attached to Zürich OSM buildings277071803 and33806998. Each building retains its photo, attributes, caption and detection confidence, followed by an inline 3D preview, Reset, and Apply model to map / Remove from map. Direct routes use `#zurich/building/<id>`. Auto rotation is5degrees/second, resumes2.5seconds after interaction, and defaults off with reduced-motion preferences. Drag or arrow keys rotate; wheel/pinch or +/- zoom.

### One model asset per building

Both preview and map now load the same original `zurich-<id>-trellis.glb`. A shared Three.js loader coalesces concurrent requests and shares geometry/textures between independent scene instances. Reference counting releases shared resources only after the last consumer closes. The preview generates its gray ground grid in JavaScript; no grid GLB or HDR file is required. The map applies the matrix from `zurich-<id>-map.json` at runtime, so there is no transformed duplicate GLB. Optional `scripts/build-map-models.py` regenerates placement JSON only. Original model bytes and embedded PBR textures are untouched.

Runtime materials preserve the original GLB PBR materials, including specular and metallic highlights. A procedural studio environment recreates the original omnidirectional fill and three broad softboxes, with ACES tone mapping and exposure1.65. No additional HDR asset is needed. Animated panorama sightlines remain visible when 3D map models are applied. The viewer and map use one vendored MIT-licensed Three.js0.160.1 runtime. Google model-viewer and the prebuilt grid scenes are no longer used.

### Placement limitations

Map origin comes from OSM. Horizontal alignment fits the whole generated mesh envelope to the footprint envelope, including roof/canopy protrusions; it is not an exact wall footprint reconstruction. Heading is approximate.277071803 uses the unverified15.0483m Microsoft merged-block proxy;33806998 uses the previous11.2m assumption. Both remain Experimental AI reconstruction. Placement manifests record source hashes, matrices and provenance; OSM attribution is retained. Models are removed and GPU resources released when leaving/switching cities.

### Validation

Shared-loader behavioral checks verify one load for simultaneous consumers, independent instances, preserved base colour, and safe release. Applying each placement matrix reproduces the previous baked map model bounds. Browser checks cover both buildings, simultaneous map display, remove/reapply, preview drag and Reset, and absence of render errors.

Model assets decreased from48.56MiB to16.34MiB (66.3% reduction). Previous scenes, HDR, legacy builder and unused viewer runtime are kept outside this repository.
