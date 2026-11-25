import { memo } from 'react';
import { PreviewView as PreviewViewComponent } from './PreviewView';
// Public UI surface. Other features and app views use this entry.
export const PreviewView = memo(PreviewViewComponent);
