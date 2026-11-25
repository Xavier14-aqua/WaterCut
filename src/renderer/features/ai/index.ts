import { memo } from 'react';
import { AIDrawer as AIDrawerComponent } from './AIDrawer';
// Public UI surface. Other features and app views use this entry.
export const AIDrawer = memo(AIDrawerComponent);
