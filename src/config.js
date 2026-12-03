'use strict';
// Configuración pública. Solo datos que pueden verse en el navegador: nunca claves secretas
// (tests/cloud-client.test.js falla si aparece una sb_secret_).
// Sin este archivo, o con los campos vacíos, no hay nube y el modo individual funciona igual.
(() => {
  MD.config = {
    supabaseUrl: 'https://fafhuaggjgeyrpfypjnj.supabase.co',
    supabaseKey: 'sb_publishable__eSyZSjxcbDUn0CjfXQ59Q_CA4H2gMx', // clave pública: va en el navegador por diseño
    accountDomain: 'players.invalid',
    onlineUrl: '',
  };
})();
