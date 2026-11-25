import { memo } from 'react';
import { ScriptView as ScriptViewComponent } from './ScriptView';
// Public UI surface. Other features and app views use this entry.
export const ScriptView = memo(ScriptViewComponent);
