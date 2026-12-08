/* ===========================================================================
   config.js — conexión con Supabase
   ---------------------------------------------------------------------------
   ESTE ES EL ÚNICO ARCHIVO QUE HAY QUE TOCAR PARA CONECTAR LA APP.

   Los dos valores salen de Supabase → Project Settings → API:

     SUPABASE_URL       "Project URL",  algo como https://xxxxx.supabase.co
     SUPABASE_ANON_KEY  "anon public",  una cadena larga que empieza por eyJ...

   Ambos son públicos por diseño: van dentro del código de cualquier app que
   use Supabase y se pueden leer desde el navegador. Lo que protege los datos
   no son estas claves, sino las políticas de la base y las funciones del
   paciente (ver carpeta sql/).

   NUNCA pongas aquí la clave `service_role`: se salta todos los permisos.
   =========================================================================== */

window.CONFIG = {

  SUPABASE_URL:      'https://rmvrpsxrrzxzsbjsxeqq.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_sfcZv6gWF6rc_0fmTUzcTw_Vek_lhrS',

  /* Modo de funcionamiento:
       'auto'   → usa Supabase si hay claves; si no, trabaja en local
       'local'  → fuerza el modo local, útil para maquetar sin conexión
       'remoto' → fuerza Supabase y avisa si faltan las claves            */
  MODO: 'auto',

  /* Cada cuántos segundos reintenta subir las sesiones que quedaron
     guardadas sin cobertura. */
  REINTENTO_SEG: 30
};
