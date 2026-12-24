/** Which models are switched on and which one is the default, until somebody saves. */
export interface ModelDraft { models: Set<string>; defaultModel: string }

/** Switch a model on or off. One model always stays on, and a default that is switched off moves to the next one. */
export function toggleModel(draft: ModelDraft, offered: string[], model: string) {
  if (!draft.models.has(model)) {
    draft.models.add(model)
    return
  }
  if (draft.models.size === 1) return
  draft.models.delete(model)
  if (draft.defaultModel === model) draft.defaultModel = offered.find(name => draft.models.has(name)) ?? ''
}

export function sameModels(draft: ModelDraft, models: string[]) {
  return draft.models.size === models.length && models.every(model => draft.models.has(model))
}

/** The models that are on, and the default itself when it is none of them: a workspace can use another provider's model. */
export function defaultOptions(draft: ModelDraft, offered: string[]) {
  const on = offered.filter(model => draft.models.has(model))
  const all = !draft.defaultModel || on.includes(draft.defaultModel) ? on : [draft.defaultModel, ...on]
  return all.map(model => ({ value: model, label: model }))
}

/** Few switches fill every row: three columns, two, or one. A long list takes three, so a new model never makes it one long column. */
export function modelColumns(total: number) {
  if (total > 6) return 3
  return total % 3 === 0 ? 3 : total % 2 === 0 ? 2 : 1
}
