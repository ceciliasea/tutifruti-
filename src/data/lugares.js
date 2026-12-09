// Países, capitales y ciudades conocidas (con foco en Argentina y Latinoamérica).
// Si un lugar no está acá, la respuesta queda "dudosa" y los jugadores la votan.
export const LUGARES = `
Afganistán, Albania, Alemania, Andorra, Angola, Antigua y Barbuda, Arabia Saudita, Argelia, Argentina, Armenia, Australia, Austria, Azerbaiyán,
Bahamas, Bangladés, Barbados, Baréin, Bélgica, Belice, Benín, Bielorrusia, Birmania, Bolivia, Bosnia, Botsuana, Brasil, Brunéi, Bulgaria, Burkina Faso, Burundi, Bután,
Cabo Verde, Camboya, Camerún, Canadá, Catar, Chad, Chile, China, Chipre, Colombia, Comoras, Congo, Corea, Corea del Norte, Corea del Sur, Costa de Marfil, Costa Rica, Croacia, Cuba,
Dinamarca, Dominica, Ecuador, Egipto, El Salvador, Emiratos Árabes Unidos, Eritrea, Escocia, Eslovaquia, Eslovenia, España, Estados Unidos, Estonia, Esuatini, Etiopía,
Filipinas, Finlandia, Fiyi, Francia, Gabón, Gambia, Georgia, Ghana, Granada, Grecia, Groenlandia, Guatemala, Guinea, Guinea Ecuatorial, Guyana,
Haití, Holanda, Honduras, Hungría, India, Indonesia, Inglaterra, Irak, Irán, Irlanda, Islandia, Islas Malvinas, Israel, Italia,
Jamaica, Japón, Jordania, Kazajistán, Kenia, Kirguistán, Kiribati, Kosovo, Kuwait, Laos, Lesoto, Letonia, Líbano, Liberia, Libia, Liechtenstein, Lituania, Luxemburgo,
Macedonia, Madagascar, Malasia, Malaui, Maldivas, Malí, Malta, Marruecos, Mauricio, Mauritania, México, Micronesia, Moldavia, Mónaco, Mongolia, Montenegro, Mozambique,
Namibia, Nauru, Nepal, Nicaragua, Níger, Nigeria, Noruega, Nueva Zelanda, Omán, Países Bajos, Pakistán, Palaos, Palestina, Panamá, Papúa Nueva Guinea, Paraguay, Perú, Polonia, Portugal, Puerto Rico,
Reino Unido, República Checa, República Dominicana, Ruanda, Rumania, Rusia, Samoa, San Marino, Santa Lucía, Senegal, Serbia, Seychelles, Sierra Leona, Singapur, Siria, Somalia, Sri Lanka, Sudáfrica, Sudán, Suecia, Suiza, Surinam,
Tailandia, Taiwán, Tanzania, Tayikistán, Timor Oriental, Togo, Tonga, Trinidad y Tobago, Túnez, Turkmenistán, Turquía, Tuvalu, Ucrania, Uganda, Uruguay, Uzbekistán, Vanuatu, Vaticano, Venezuela, Vietnam, Yemen, Yibuti, Zambia, Zimbabue,

Buenos Aires, Ciudad de Buenos Aires, CABA, La Plata, Mar del Plata, Bahía Blanca, Tandil, Necochea, Olavarría, Junín, Pergamino, Luján, Quilmes, Lanús, Avellaneda, Lomas de Zamora, Morón, San Isidro, Tigre, Pilar, Zárate, Campana, Azul, Chivilcoy, Tres Arroyos, Villa Gesell, Pinamar, San Nicolás,
Córdoba, Río Cuarto, Villa María, Villa Carlos Paz, Alta Gracia, Jesús María, Cosquín, La Falda, San Francisco,
Santa Fe, Rosario, Rafaela, Venado Tuerto, Reconquista, Mendoza, San Rafael, Godoy Cruz, Malargüe, Tunuyán, San Juan, San Luis, Villa Mercedes, Merlo,
Tucumán, San Miguel de Tucumán, Tafí del Valle, Salta, Cafayate, Jujuy, San Salvador de Jujuy, Humahuaca, Tilcara, Purmamarca, Catamarca, La Rioja, Chilecito, Santiago del Estero, Termas de Río Hondo,
Corrientes, Goya, Posadas, Misiones, Puerto Iguazú, Oberá, Resistencia, Chaco, Formosa, Clorinda, Entre Ríos, Paraná, Concordia, Gualeguaychú, Colón, Concepción del Uruguay,
Neuquén, San Martín de los Andes, Villa La Angostura, Río Negro, Bariloche, San Carlos de Bariloche, Viedma, General Roca, Cipolletti, El Bolsón, La Pampa, Santa Rosa, General Pico,
Chubut, Rawson, Trelew, Puerto Madryn, Comodoro Rivadavia, Esquel, Santa Cruz, Río Gallegos, El Calafate, El Chaltén, Caleta Olivia, Tierra del Fuego, Ushuaia, Río Grande,

Montevideo, Punta del Este, Colonia, Colonia del Sacramento, Salto, Paysandú, Maldonado, Piriápolis, Asunción, Encarnación, Ciudad del Este, Santiago, Santiago de Chile, Valparaíso, Viña del Mar, Concepción, Antofagasta, La Serena, Temuco, Puerto Montt, Punta Arenas, Iquique, Arica,
La Paz, Santa Cruz de la Sierra, Cochabamba, Sucre, Potosí, Oruro, Lima, Cusco, Cuzco, Arequipa, Trujillo, Iquitos, Piura, Quito, Guayaquil, Cuenca, Bogotá, Medellín, Cali, Cartagena, Barranquilla, Santa Marta, Bucaramanga,
Caracas, Maracaibo, Valencia, Mérida, Barquisimeto, Río de Janeiro, San Pablo, São Paulo, Brasilia, Salvador, Salvador de Bahía, Florianópolis, Porto Alegre, Curitiba, Recife, Fortaleza, Belo Horizonte, Manaos, Natal, Búzios,
Ciudad de México, Guadalajara, Monterrey, Puebla, Cancún, Tijuana, Acapulco, Oaxaca, Mérida, Veracruz, Playa del Carmen, Tulum, León, Querétaro,
La Habana, Varadero, Santiago de Cuba, Santo Domingo, Punta Cana, San Juan, Ciudad de Panamá, San José, Managua, Tegucigalpa, San Salvador, Ciudad de Guatemala, Antigua,
Nueva York, Los Ángeles, Miami, Chicago, San Francisco, Las Vegas, Washington, Boston, Houston, Dallas, Orlando, Filadelfia, Seattle, Nueva Orleans, Atlanta, Detroit, Denver, San Diego, Austin, Toronto, Montreal, Vancouver, Ottawa, Quebec,
Madrid, Barcelona, Sevilla, Valencia, Bilbao, Málaga, Granada, Zaragoza, Salamanca, Toledo, Córdoba, Palma de Mallorca, Ibiza, San Sebastián, Pamplona, Santander, Oviedo, Gijón, Vigo, La Coruña, Santiago de Compostela, Alicante, Murcia, Cádiz, Marbella, Tenerife, Las Palmas, Valladolid, Burgos, León, Segovia,
París, Lyon, Marsella, Niza, Burdeos, Toulouse, Lille, Estrasburgo, Cannes, Roma, Milán, Nápoles, Florencia, Venecia, Turín, Bolonia, Génova, Palermo, Pisa, Verona, Siena,
Londres, Liverpool, Manchester, Birmingham, Oxford, Cambridge, Edimburgo, Glasgow, Dublín, Belfast, Lisboa, Oporto, Berlín, Múnich, Hamburgo, Fráncfort, Colonia, Stuttgart, Dresde, Düsseldorf,
Ámsterdam, Róterdam, La Haya, Bruselas, Brujas, Amberes, Ginebra, Zúrich, Berna, Basilea, Viena, Salzburgo, Praga, Budapest, Varsovia, Cracovia, Bratislava, Liubliana, Zagreb, Belgrado, Sarajevo, Bucarest, Sofía, Atenas, Tesalónica,
Copenhague, Estocolmo, Oslo, Helsinki, Reikiavik, Moscú, San Petersburgo, Kiev, Minsk, Riga, Vilna, Tallin, Estambul, Ankara, Esmirna,
Tokio, Osaka, Kioto, Hiroshima, Pekín, Shanghái, Hong Kong, Cantón, Macao, Seúl, Busán, Pionyang, Taipéi, Bangkok, Hanói, Saigón, Manila, Yakarta, Bali, Kuala Lumpur, Singapur, Nueva Delhi, Delhi, Bombay, Calcuta, Katmandú, Dubái, Abu Dabi, Doha, Riad, La Meca, Teherán, Bagdad, Jerusalén, Tel Aviv, Beirut, Damasco, Amán,
El Cairo, Alejandría, Casablanca, Marrakech, Rabat, Tánger, Túnez, Argel, Trípoli, Dakar, Lagos, Abuya, Acra, Nairobi, Adís Abeba, Johannesburgo, Ciudad del Cabo, Pretoria, Durban, Luanda, Kinsasa, Zanzíbar,
Sídney, Melbourne, Brisbane, Perth, Adelaida, Canberra, Auckland, Wellington
`.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
