// `message` is a translation key (for example `placed` or `routeErrors.blocked`),
// resolved at render time so it follows the current language.
export const createStatusSlice = set => ({
  message: null,
  saveStatus: null,
  warehousePicker: { instanceId: null, open: false, session: 0 },
  confirmClear: false,

  setMessage: message => set({ message }),
  setSaveStatus: saveStatus => set({ saveStatus }),
  openWarehousePicker: instanceId => set(state => ({
    warehousePicker: { instanceId, open: true, session: state.warehousePicker.session + 1 },
  })),
  closeWarehousePicker: () => set(state => ({ warehousePicker: { ...state.warehousePicker, open: false } })),
  setConfirmClear: confirmClear => set({ confirmClear }),
})
