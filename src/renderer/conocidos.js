/* Brújula Viajes · Datos conocidos de creadores de viajes (ejemplos reales que la app usa como pista)
   Son afirmaciones de terceros (TikTok, Instagram…): no están comprobadas ni se sabe si siguen vigentes. */
'use strict';
const Conocidos = (() => {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Códigos de creadores: valen para un sitio de reservas, no para un destino concreto
  const CODIGOS = [
    { codigo: '4MALETASPORELMUNDO', sitio: 'Quehoteles.com', url: 'https://www.quehoteles.com', descuento: '5 % extra', creador: '@4maletasporelmundo (TikTok)', visto: '2026-12', nota: 'Descuento adicional al reservar en Quehoteles.com con este código. Visto en un TikTok; compruébalo al pagar.' }
  ];
  // Alojamientos que han enseñado creadores, por destino
  const ALOJAMIENTOS = [
    { destinos: ['rust', 'europa-park', 'europa park', 'ortenau', 'ringsheim'], nombre: 'Apartamento cerca de Europa-Park (nombre no visible en la captura)', zona: 'Europa-Park, distrito de Ortenau (Rust, Alemania)',
      detalle: 'Cama doble, litera doble, baño privado y pequeña cocina equipada. Aparcamiento incluido.', precioNoche: 98, reservadoEn: 'Quehoteles.com', codigo: '4MALETASPORELMUNDO', creador: '@4maletasporelmundo (TikTok)', visto: '2026-12',
      nota: 'Precio de la noche que afirma el creador; puede haber cambiado. Busca en Quehoteles con tus fechas para ver el precio real.' }
  ];
  const codigos = () => CODIGOS.slice();
  const alojamientos = v => { const d = norm((v.destinos || []).join(' ') + ' ' + (v.destino || '')); return ALOJAMIENTOS.filter(a => a.destinos.some(x => d.includes(x))); };
  return { codigos, alojamientos, CODIGOS };
})();
window.Conocidos = Conocidos;
