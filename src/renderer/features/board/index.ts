import { memo } from 'react';
import { IdeaBoard as IdeaBoardComponent } from './IdeaBoard';
// Public UI surface. Other features and app views use this entry.
export const IdeaBoard = memo(IdeaBoardComponent);
