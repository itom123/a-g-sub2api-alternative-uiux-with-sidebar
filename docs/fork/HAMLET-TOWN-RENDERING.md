# Town renderer: opaque vertex paint

AG's pixel-art models are still the geometry authored in `town/inkline/src/render/pixi3d/assets`.
The browser has no simulation authority. This renderer change does not change the engine version,
usage rewards, saved towns, hydrology or permissions.

Previously each colour of each model needed its own geometry and material. Thousands of those
parts made developed towns expensive to draw. `paint-batches.ts` combines opaque parts by role,
pixel-surface pattern and glass treatment. Every original triangle, normal and authored colour is
retained. Different roles, patterns, glass shading and transparent surfaces remain separate.
The authored colours travel as flat integer varyings on both GPU backends, so a triangle keeps its
paint colour. The existing linear-light tint, surface condition, snow and pixel outlines still apply.

Per-person palette swaps use the original parts. `ModelHandle.colors` can switch that path even
after a model was acquired; changing back reuses the painted model. Geometry remains available for
the original ray picker. Both paths keep the bounded idle-template cache and normal disposal.

Verification must include triangle/normal/colour conservation, a late palette swap with ray picking
and disposal, both real GPU backends, camera/weather/save replacement and picture export. Compare
paused pictures with the exact released viewer, and retain any differences. Combining draws can
change which face wins a depth tie at a shared edge: it is not valid to call those pictures identical.
Also compare actual frame intervals on a developed synthetic town against the immutable release on
the same machine. Draw-call counts alone are not a performance acceptance test.

The immutable package includes the rebuilt viewer. Rolling back the package restores its old viewer;
no database migration, save rewrite, engine downgrade or data restoration is required. This work
does not remove the separate 240-home or construction-time caps, implement a larger world, or
establish performance on a physical phone.
