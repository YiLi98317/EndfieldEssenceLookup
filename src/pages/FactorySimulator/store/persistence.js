import { STORAGE_KEY, deserializeDraft, serializeDraft } from '../domain/model.js'

const attached = new WeakMap()

function readDraft(storage) {
  try {
    return deserializeDraft(storage?.getItem(STORAGE_KEY) ?? null)
  } catch {
    return deserializeDraft(null)
  }
}

// Writes the plain V2 draft (not a middleware envelope) so existing saves keep loading.
export function attachPersistence(store, storage) {
  if (attached.has(store)) return attached.get(store)

  const save = draft => {
    try {
      storage.setItem(STORAGE_KEY, serializeDraft(draft))
      store.setState({ saveStatus: 'saved' })
    } catch {
      store.setState({ saveStatus: 'error' })
    }
  }

  store.setState({ draft: readDraft(storage) })
  save(store.getState().draft)
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.draft !== previous.draft) save(state.draft)
  })
  const detach = () => {
    unsubscribe()
    attached.delete(store)
  }
  attached.set(store, detach)
  return detach
}
