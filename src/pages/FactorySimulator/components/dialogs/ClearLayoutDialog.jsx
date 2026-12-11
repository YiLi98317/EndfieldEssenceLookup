import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material'
import { factoryActions, useFactoryStore } from '../../store/factoryStore'
import { useFactoryText } from '../../hooks/useFactoryText'

export default function ClearLayoutDialog() {
  const text = useFactoryText()
  const open = useFactoryStore(state => state.confirmClear)
  const { setConfirmClear, clearLayout } = factoryActions()

  return (
    <Dialog open={open} onClose={() => setConfirmClear(false)} aria-labelledby="factory-clear-title">
      <DialogTitle id="factory-clear-title">{text.clearTitle}</DialogTitle>
      <DialogContent>
        <DialogContentText>{text.clearBody}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setConfirmClear(false)}>{text.keep}</Button>
        <Button color="error" onClick={clearLayout}>{text.clear}</Button>
      </DialogActions>
    </Dialog>
  )
}
