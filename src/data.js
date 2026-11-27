// Mocked data for the tools. All prices are in EUR.
// Real APIs (weather, flights, hotels) could replace these later without changing the agent.

export const CITIES = {
  barcelona: {
    name: "Barcelona",
    foodPerDay: 35,
    climate: { tempByMonth: [14, 15, 17, 19, 22, 26, 29, 29, 26, 22, 17, 14], rainChance: 0.2 },
    hotels: [
      { name: "Hostel One Paralelo", area: "Poble-sec", pricePerNight: 32, rating: 4.6 },
      { name: "Hotel Ciutat Vella", area: "El Raval", pricePerNight: 85, rating: 4.3 },
      { name: "Casa Bonay", area: "Eixample", pricePerNight: 160, rating: 4.7 },
    ],
    attractions: [
      { name: "Sagrada Familia", category: "history", cost: 26, hours: 2, indoor: true },
      { name: "Park Guell", category: "nature", cost: 10, hours: 2, indoor: false },
      { name: "Picasso Museum", category: "museum", cost: 15, hours: 2, indoor: true },
      { name: "Gothic Quarter walk", category: "history", cost: 0, hours: 2, indoor: false },
      { name: "Barceloneta beach", category: "nature", cost: 0, hours: 3, indoor: false },
      { name: "La Boqueria market", category: "food", cost: 15, hours: 1, indoor: true, dietary: ["vegetarian", "vegan"] },
      { name: "Tapas tour in El Born", category: "food", cost: 40, hours: 3, indoor: true, dietary: ["vegetarian"] },
      { name: "Montjuic Castle", category: "history", cost: 5, hours: 2, indoor: false },
      { name: "Teatre-Museu del Clown", category: "nightlife", cost: 20, hours: 2, indoor: true },
    ],
  },
  rome: {
    name: "Rome",
    foodPerDay: 30,
    climate: { tempByMonth: [12, 13, 16, 19, 23, 28, 31, 31, 27, 22, 16, 13], rainChance: 0.25 },
    hotels: [
      { name: "The Beehive", area: "Termini", pricePerNight: 45, rating: 4.5 },
      { name: "Hotel Campo de' Fiori", area: "Centro Storico", pricePerNight: 140, rating: 4.6 },
    ],
    attractions: [
      { name: "Colosseum", category: "history", cost: 18, hours: 2, indoor: false },
      { name: "Vatican Museums", category: "museum", cost: 20, hours: 3, indoor: true },
      { name: "Pantheon", category: "history", cost: 5, hours: 1, indoor: true },
      { name: "Trastevere food walk", category: "food", cost: 35, hours: 3, indoor: false, dietary: ["vegetarian"] },
      { name: "Villa Borghese park", category: "nature", cost: 0, hours: 2, indoor: false },
      { name: "Borghese Gallery", category: "museum", cost: 15, hours: 2, indoor: true },
      { name: "Trevi Fountain at night", category: "nightlife", cost: 0, hours: 1, indoor: false },
    ],
  },
  vienna: {
    name: "Vienna",
    foodPerDay: 35,
    climate: { tempByMonth: [1, 3, 8, 13, 18, 22, 24, 24, 19, 13, 7, 2], rainChance: 0.3 },
    hotels: [
      { name: "Wombat's City Hostel", area: "Naschmarkt", pricePerNight: 38, rating: 4.4 },
      { name: "Hotel Rathaus Wein & Design", area: "Josefstadt", pricePerNight: 150, rating: 4.7 },
    ],
    attractions: [
      { name: "Schonbrunn Palace", category: "history", cost: 26, hours: 3, indoor: true },
      { name: "Belvedere (Klimt)", category: "museum", cost: 17, hours: 2, indoor: true },
      { name: "Naschmarkt food stalls", category: "food", cost: 15, hours: 1, indoor: false, dietary: ["vegetarian", "vegan", "halal"] },
      { name: "Prater and Giant Ferris Wheel", category: "nature", cost: 14, hours: 2, indoor: false },
      { name: "State Opera standing ticket", category: "nightlife", cost: 15, hours: 3, indoor: true },
      { name: "Christmas market Rathausplatz", category: "food", cost: 10, hours: 2, indoor: false, dietary: ["vegetarian"] },
    ],
  },
  prague: {
    name: "Prague",
    foodPerDay: 25,
    climate: { tempByMonth: [0, 2, 6, 12, 17, 20, 23, 23, 18, 12, 6, 1], rainChance: 0.3 },
    hotels: [
      { name: "Sir Toby's Hostel", area: "Holesovice", pricePerNight: 25, rating: 4.5 },
      { name: "Hotel Josef", area: "Old Town", pricePerNight: 120, rating: 4.6 },
    ],
    attractions: [
      { name: "Prague Castle", category: "history", cost: 18, hours: 3, indoor: true },
      { name: "Charles Bridge walk", category: "history", cost: 0, hours: 1, indoor: false },
      { name: "National Gallery", category: "museum", cost: 12, hours: 2, indoor: true },
      { name: "Letna Park", category: "nature", cost: 0, hours: 2, indoor: false },
      { name: "Vegan lunch at Maitrea", category: "food", cost: 15, hours: 1, indoor: true, dietary: ["vegetarian", "vegan"] },
      { name: "Jazz club Reduta", category: "nightlife", cost: 15, hours: 2, indoor: true },
    ],
  },
};

// Round-trip economy prices from an origin city to a destination (EUR, per person).
export const FLIGHTS = {
  "prague-barcelona": [
    { airline: "Vueling", price: 95, depart: "07:10", arrive: "09:35" },
    { airline: "Ryanair", price: 62, depart: "06:00", arrive: "08:30" },
    { airline: "Czech Airlines", price: 180, depart: "13:20", arrive: "15:45" },
  ],
  "prague-rome": [
    { airline: "Ryanair", price: 58, depart: "06:30", arrive: "08:25" },
    { airline: "ITA Airways", price: 150, depart: "11:00", arrive: "12:55" },
  ],
  "prague-vienna": [{ airline: "RegioJet train", price: 30, depart: "08:00", arrive: "12:00" }],
  "budapest-barcelona": [{ airline: "Wizz Air", price: 70, depart: "06:15", arrive: "09:05" }],
  "budapest-rome": [{ airline: "Wizz Air", price: 55, depart: "07:00", arrive: "09:00" }],
  "budapest-vienna": [{ airline: "OBB Railjet", price: 25, depart: "09:00", arrive: "11:40" }],
};
