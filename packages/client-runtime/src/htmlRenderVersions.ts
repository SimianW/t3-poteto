export interface HtmlRenderVersions<Render> {
  /** The newest version of each updated visual, by the id of its first version. */
  readonly newestByFirstId: ReadonlyMap<string, Render>;
  /** Renders that show in the place of their first version instead of their own. */
  readonly updateIds: ReadonlySet<string>;
}

/** An agent updates a visual in place by rendering again under the same title. */
export function htmlRenderVersions<Render extends { readonly id: string }>(
  renders: Iterable<Render>,
  titleOf: (render: Render) => string,
): HtmlRenderVersions<Render> {
  const firstIdByTitle = new Map<string, string>();
  const newestByFirstId = new Map<string, Render>();
  const updateIds = new Set<string>();
  for (const render of renders) {
    const title = titleOf(render);
    const firstId = firstIdByTitle.get(title);
    if (firstId === undefined) {
      firstIdByTitle.set(title, render.id);
      continue;
    }
    newestByFirstId.set(firstId, render);
    updateIds.add(render.id);
  }
  return { newestByFirstId, updateIds };
}
