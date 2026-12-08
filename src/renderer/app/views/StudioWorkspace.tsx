import { Inspector } from '../Inspector';
import { UIErrorBoundary } from '../../ui/UIErrorBoundary';
import type { AppModel } from '../useAppController';
import { ResourceSidebar } from './ResourceSidebar';
import { WorkflowStage } from './WorkflowStage';

export function StudioWorkspace({ model }: { model: AppModel }) {
  const {
    busy,
    duration,
    library,
    mode,
    patchIdea,
    patchMeta,
    patchShot,
    patchTrim,
    project,
    refreshed,
    run,
    runQuiet,
    select,
    selection,
    setMessage,
    setSelection,
  } = model;
  const activeProject = mode === 'project' && project;
  return (
    activeProject && (
      <div className="workspace" data-has-selection={!!selection}>
        <ResourceSidebar model={model} />
        <WorkflowStage model={model} />
        <UIErrorBoundary
          scope="inspector"
          resetKey={`${selection?.scope}:${selection?.kind}:${selection?.id}`}
          onReset={() => setSelection(null)}
        >
          <Inspector
            selection={selection}
            project={project}
            library={library}
            busy={busy}
            onClose={() => setSelection(null)}
            onNotice={setMessage}
            onRun={run}
            onQuietRun={runQuiet}
            onPatchShot={patchShot}
            onPatchMeta={patchMeta}
            onPatchTrim={patchTrim}
            onPatchIdea={patchIdea}
            onRefresh={refreshed}
            onDuration={duration}
            onSelectShot={(id) => select('project', 'shot', id)}
            onNavigateIdea={(id) => select('library', 'idea', id)}
          />
        </UIErrorBoundary>
      </div>
    )
  );
}
