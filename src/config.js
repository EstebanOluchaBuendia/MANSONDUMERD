'use strict';
// Configuración pública. Solo datos que pueden verse en el navegador: nunca claves secretas.
// Vacía = sin nube; el modo individual funciona igual (y también sin este archivo).
(() => {
  MD.config = {
    supabaseUrl: '',
    supabaseKey: '',     // clave pública sb_publishable_…
    accountDomain: '',
    onlineUrl: '',
  };
})();
