import { memo } from 'react';
import {
  statusLabel,
  StoryboardView as StoryboardViewComponent,
} from './StoryboardView';
// Public UI surface. Other features and app views use this entry.
export { statusLabel };
export const StoryboardView = memo(StoryboardViewComponent);
export { ShotInspector } from './ShotInspector';
