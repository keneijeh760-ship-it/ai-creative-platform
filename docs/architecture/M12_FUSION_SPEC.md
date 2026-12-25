# M12 — Fusion (Compositing) Workspace Specification

**Status:** Specification (implementation not yet authorized)
**Decision basis:** D56 (APPROVED/VALIDATE), D25 (TRACEABILITY REQUIRED), D26 (TRACEABILITY REQUIRED)
**Dependencies:** M10 (workspaces), M8 (timeline), M7 (native engine)
**Open:** D56 schema, units, serialization; D26 contract fields

## 1. Purpose

Define the Fusion compositing workspace: first-class composite project objects with stable IDs, ordered layers, media/asset/nested-composite references, transforms, opacity, basic masks, undo/reversible operations, and one level of nesting.

## 2. D56 requirements (from decision register)

- First-class composite project objects with stable IDs
- Ordered layers
- Media, asset, and nested-composite references
- Position, scale, rotation, opacity, and basic masks
- Edit workspace support for referencing a composite as a timeline clip
- Undo and reversible operations
- One level of nesting initially
- Cycle detection
- Advanced node graphs, tracking, and keying deferred

## 3. Composite data model

### 3.1 Composite object
```typescript
interface Composite {
  id: string;                    // UUID v4, stable
  name: string;                  // user-facing name
  projectId: string;             // owning project
  width: number;                 // canvas width (pixels)
  height: number;                // canvas height (pixels)
  frameRate: RationalTime;       // composition frame rate
  duration: RationalTime;        // total duration
  layers: CompositeLayer[];      // ordered, bottom-to-top
  createdAt: string;
  updatedAt: string;
}
```

### 3.2 Composite layer
```typescript
interface CompositeLayer {
  id: string;                    // UUID v4, stable
  compositeId: string;           // parent composite
  type: 'media' | 'asset' | 'nested-composite' | 'solid' | 'text';
  sourceId: string;              // assetId, compositeId, or solid color
  name: string;                  // layer name
  order: number;                 // z-order (0 = bottom)
  visible: boolean;
  locked: boolean;
  opacity: number;               // 0.0–1.0
  blendMode: BlendMode;          // normal, multiply, screen, overlay, etc.
  transform: LayerTransform;
  mask: LayerMask | null;
  effects: LayerEffects | null;
}
```

### 3.3 Layer transform (rational units)
```typescript
interface LayerTransform {
  positionX: number;             // pixels (rational via numerator/denominator)
  positionY: number;             // pixels
  scaleX: number;                // 1.0 = 100%
  scaleY: number;                // 1.0 = 100%
  rotation: number;              // degrees
  anchorX: number;               // 0.0–1.0 (relative to layer)
  anchorY: number;               // 0.0–1.0
}
```

### 3.4 Layer mask
```typescript
interface LayerMask {
  type: 'rectangle' | 'ellipse' | 'path';
  inverted: boolean;
  feather: number;               // 0.0–1.0
  // Rectangle
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  // Ellipse
  cx?: number;
  cy?: number;
  rx?: number;
  ry?: number;
  // Path
  pathData?: string;             // SVG path data
}
```

### 3.5 Blend modes
```typescript
type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' |
  'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' |
  'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';
```

### 3.6 Layer effects
```typescript
interface LayerEffects {
  brightness?: number;           // -1.0 to 1.0
  contrast?: number;             // 0.5 to 2.0
  saturation?: number;            // 0.0 to 3.0
  blur?: number;                 // 0.0 to 100.0 (pixels)
  sharpen?: number;              // 0.0 to 1.0
}
```

## 4. Units specification

| Property | Unit | Rationale |
|---|---|---|
| Position (X, Y) | Pixels (integer) | Matches composition canvas coordinate space |
| Scale | Ratio (1.0 = 100%) | Resolution-independent |
| Rotation | Degrees (float) | Industry standard for compositing |
| Opacity | 0.0–1.0 (float) | Standard alpha range |
| Feather | 0.0–1.0 (float) | Relative to mask size |
| Anchor | 0.0–1.0 (relative) | Resolution-independent |
| Blur | Pixels (float) | Matches visual output |
| Duration/Time | RationalTime (numerator/denominator) | D53: avoid float drift |
| Frame rate | RationalTime | D53: exact rational rates |

## 5. Serialization

### 5.1 Storage format
Composites are stored as JSON in the project content (alongside composition, assets, linkGroups). Schema version: `LOCAL_COMPOSITE_SCHEMA_VERSION = 1`.

### 5.2 JSON schema
```json
{
  "schemaVersion": 1,
  "composites": [
    {
      "id": "uuid",
      "name": "string",
      "projectId": "uuid",
      "width": 1920,
      "height": 1080,
      "frameRate": { "numerator": 30, "denominator": 1 },
      "duration": { "numerator": 150, "denominator": 1 },
      "layers": [
        {
          "id": "uuid",
          "compositeId": "uuid",
          "type": "media",
          "sourceId": "asset-uuid",
          "name": "Layer 1",
          "order": 0,
          "visible": true,
          "locked": false,
          "opacity": 1.0,
          "blendMode": "normal",
          "transform": {
            "positionX": 0,
            "positionY": 0,
            "scaleX": 1.0,
            "scaleY": 1.0,
            "rotation": 0,
            "anchorX": 0.5,
            "anchorY": 0.5
          },
          "mask": null,
          "effects": null
        }
      ],
      "createdAt": "ISO8601",
      "updatedAt": "ISO8601"
    }
  ]
}
```

### 5.3 Nested composite reference
A layer with `type: 'nested-composite'` references another composite by `sourceId`. Nesting is limited to 1 level (D56). Cycle detection prevents circular references.

### 5.4 Timeline integration
A composite can be referenced as a timeline clip by adding a `CompositeClip` variant to the timeline model. The composite renders as a single clip on the timeline.

## 6. Cycle detection

Before adding a nested-composite layer, verify that the referenced composite does not transitively reference the current composite. Algorithm: DFS from the referenced composite; if the current composite is reachable, reject.

## 7. Commands

New command types (to be added to `CommandPayloads` after authorization):
- `CreateComposite`: name, width, height, frameRate
- `AddCompositeLayer`: compositeId, type, sourceId, order
- `RemoveCompositeLayer`: compositeId, layerId
- `ReorderCompositeLayers`: compositeId, layerIds[]
- `SetCompositeLayerTransform`: compositeId, layerId, transform
- `SetCompositeLayerOpacity`: compositeId, layerId, opacity
- `SetCompositeLayerMask`: compositeId, layerId, mask
- `SetCompositeLayerEffects`: compositeId, layerId, effects
- `DeleteComposite`: compositeId
- `AddCompositeToTimeline`: compositeId, trackId, start

## 8. Undo/reversible operations

Each composite mutation produces an inverse operation (D42, D52). The inverse is stored in the journal alongside the forward operation.

## 9. Library investigation

| Library | Purpose | Compatibility | License |
|---|---|---|---|
| FFmpeg (libavfilter) | Compositing (overlay, blend, mask) | High — already integrated | LGPL/GPL (D30) |
| WebGL/Canvas | Real-time preview | High — browser-native | N/A |
| Three.js | 3D compositing, transform gizmos | Medium | MIT |
| fabric.js | Canvas-based object manipulation | Medium | MIT |

## 10. Open decisions
- D56 schema/units/serialization (APPROVED/VALIDATE)
- D26 contract fields (TRACEABILITY REQUIRED)
- D25 Fusion MVP scope (TRACEABILITY REQUIRED)
- Whether composites live in project content or separate store
- Nesting depth (1 level initially, D56)
- Blend mode support matrix
- Mask path format (SVG vs custom)
- Whether composite rendering uses Rust engine or FFmpeg
