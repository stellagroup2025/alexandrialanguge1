/** Traducciones: mensajes del servidor (acciones y errores). */
export const server: Record<string, string> = {
  // Clases (app/admin/actions/lessons.ts)
  'No se puede modificar una clase ya realizada.': 'A lesson that is already done cannot be changed.',
  'La clase ya está realizada. Reábrela antes si es un error.': 'The lesson is already done. Reopen it first if this is a mistake.',
  'Sólo se pueden eliminar clases programadas.': 'Only scheduled lessons can be deleted.',
  'La fecha de fin debe ser posterior al inicio': 'The end date must be after the start date',
  'No se puede editar una clase ya realizada.': 'A lesson that is already done cannot be edited.',
  'Elige al menos dos alumnos': 'Choose at least two students',
  'Elige al menos dos alumnos.': 'Choose at least two students.',
  'Se solapa con {list}.': 'It overlaps with {list}.',
  'otra clase': 'another lesson',
  'Se crearon {created} clases, pero falló una serie: {error}': '{created} lessons were created, but one series failed: {error}',

  // Cobros (app/admin/actions/payments.ts)
  'El importe debe ser mayor que cero': 'The amount must be greater than zero',
  'Pon un nombre al bono': 'Give the pack a name',

  // Alumnos (app/admin/actions/students.ts)
  'El nombre es obligatorio': 'The name is required',
  'Email no válido': 'Invalid email',
  'El email es obligatorio (del alumno o de la familia).': 'The email is required (the student’s or the family’s).',
  'Elige al menos un día': 'Choose at least one day',
  'Teléfono no válido. Usa el formato +34 600 000 000.': 'Invalid phone number. Use the format +34 600 000 000.',
  'Teléfono del responsable no válido.': "Invalid phone number for the payer.",
  'Ya existe un alumno con ese teléfono: {name}.': 'There is already a student with that phone number: {name}.',
  'Sala de {provider} creada.': '{provider} room created.',
  'Atención: no se pudo crear la sala de {provider} ({error})': 'Warning: the {provider} room could not be created ({error})',
  'Alumno creado, pero no se pudo crear el horario: {error}': 'Student created, but the schedule could not be created: {error}',
  'El alumno se ha archivado, pero no se pudieron revisar sus horarios fijos: {error}':
    "The student has been archived, but their regular schedules couldn't be checked: {error}",
  'El alumno se ha archivado, pero no se pudo terminar un horario fijo: {error}':
    "The student has been archived, but a regular schedule couldn't be ended: {error}",
  'Escribe BORRAR para confirmar.': 'Type BORRAR to confirm.',
  'No se encuentra el alumno.': 'Student not found.',

  // Ajustes y equipo (app/admin/actions/settings.ts, team.ts)
  'Prefijo no válido': 'Invalid country code',
  'El mensaje no puede estar vacío': 'The message cannot be empty',
  'Pon un nombre': 'Enter a name',
  'La fecha final debe ser igual o posterior a la inicial': 'The end date must be on or after the start date',
  'El teléfono no es válido.': 'The phone number is not valid.',
  'Indica también su nombre.': 'Enter their name too.',

  // Contactos de la web (app/admin/actions/leads.ts)
  'Ese contacto ya no existe.': 'That contact no longer exists.',

  // Importar calendario (app/admin/actions/import.ts, lib/admin/ics.ts)
  'Falta el nombre de algún alumno': 'A student name is missing',
  'No se encuentra el alumno elegido para «{name}».': 'The student chosen for “{name}” was not found.',
  'El archivo .zip no es válido.': 'The .zip file is not valid.',
  'El .zip usa una compresión que no se puede leer. Descomprímelo y sube el .ics.':
    'The .zip uses a compression that cannot be read. Unzip it and upload the .ics file.',

  // Videollamadas (app/admin/actions/video.ts, lib/integrations, app/admin/integraciones)
  'Primero conecta la cuenta de {provider}.': 'Connect the {provider} account first.',
  '{provider} no está configurado.': '{provider} is not set up.',
  'Este alumno ya tiene una sala creada.': 'This student already has a room.',
  'VIDEO_TOKEN_KEY falta o no es válida en el servidor (debe ser de 32 bytes en base64).':
    'VIDEO_TOKEN_KEY is missing or invalid on the server (it must be 32 bytes in base64).',
  'La conexión no se completó. Vuelve a conectar.': 'The connection was not completed. Connect again.',
  'La integración no está configurada en el servidor.': 'The integration is not set up on the server.',
  'No hay ninguna cuenta conectada. Conéctala en Ajustes.': 'No account is connected. Connect it in Settings.',
  'La sesión con la cuenta ha caducado. Vuelve a conectarla en Ajustes.':
    'The session with the account has expired. Reconnect it in Settings.',
  'La cuenta ya no da permiso. Vuelve a conectarla en Ajustes.':
    'The account no longer grants permission. Reconnect it in Settings.',
  'No se ha podido completar con el servicio de videollamadas. Inténtalo de nuevo.':
    'Could not complete the request with the video call service. Please try again.',
  // Guardados en video_connections.last_error (se muestran en Ajustes).
  'La sesión ha caducado. Vuelve a conectar la cuenta.': 'The session has expired. Reconnect the account.',
  'Se quitó el permiso desde Zoom. Vuelve a conectar la cuenta.': 'Permission was removed from Zoom. Reconnect the account.',
  // Vuelta de Zoom/Google (?video_msg=…)
  'La conexión ha caducado o no es válida. Vuelve a pulsar «Conectar».':
    'The connection has expired or is not valid. Click “Connect” again.',
  'No se recibió el permiso.': 'Permission was not received.',
  'Google no dio permiso permanente. Quita el acceso de la app en tu cuenta de Google y vuelve a conectar.':
    "Google didn't grant permanent access. Remove the app's access in your Google account and connect again.",

  // Google Calendar (lib/integrations/google-calendar.ts, calendar-sync.ts, actions/calendar.ts)
  'La cuenta de Google ya no da permiso. Vuelve a conectarla en Ajustes.':
    'The Google account no longer gives access. Reconnect it in Settings.',
  'La cuenta de Google ya no da permiso. Vuelve a conectarla.': 'The Google account no longer gives access. Reconnect it.',
  'Google pide esperar un poco. Se seguirá copiando en unos minutos.':
    'Google asks to wait a little. Copying will continue in a few minutes.',
  'Google no dio permiso para el calendario. Al conectar, marca la casilla de Google Calendar.':
    "Google didn't grant access to the calendar. When connecting, tick the Google Calendar box.",
  'Google Calendar ({what}): {detail}': 'Google Calendar ({what}): {detail}',
  'El calendario «Clases» ya no existe en Google.': 'The "Clases" calendar no longer exists in Google.',
  'Primero conecta tu Google Calendar.': 'Connect your Google Calendar first.',
  'Ya se está copiando. Prueba otra vez en un minuto.': 'It is already copying. Try again in a minute.',
  'Aviso no válido': 'Invalid reminder',
}
