import { CalendarImport } from '../calendar-import'
import { PanelSheet } from '../panel-sheet'

/** Importar alumnos y clases desde Google Calendar (?panel=importar). */
export function ImportPanel() {
  return (
    <PanelSheet title='Importar de Google Calendar' description='Tus alumnos y clases de hoy en adelante, revisados antes de guardar.'>
      <CalendarImport />
    </PanelSheet>
  )
}
