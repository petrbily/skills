# @skills/daylight

A theme preference — Light, Dark, System or Sun — and the switch to pick it.
_Sun_ makes the page light between local sunrise and sunset and dark the rest
of the time. Copied from petrbily/internal-apps (`packages/daylight`, where `experiments/daylight` is its demo); MIT licensed here.

```ts
import {
  estimateFromTimeZone,
  requestGeolocation,
  watchDaylight,
  applyTheme,
} from "@skills/daylight";
import { ThemeSwitch } from "@skills/daylight/react";
```

The core (`solar`, `zoned`, `location`, `theme`) has no dependencies and no
React. It applies the Tailwind `.dark` class that the design tokens uses.
Apps that render the switch must let Tailwind scan this package:

```css
@source "../../../packages/daylight/src";
```

See `experiments/daylight/README.md` for the decisions behind it.
