export interface DefaultProductSeed {
	slug: string;
	sku: string;
	name: {
		es: string;
		en: string;
	};
	shortDescription: {
		es: string;
		en: string;
	};
	description: {
		es: string;
		en: string;
	};
	price: number;
	weight: string;
	images: string[];
	collection: "bars" | "pantry" | "gifts";
	origin?: string;
	tastingNotes?: string[];
	badges?: string[];
	featured?: boolean;
	inventoryQuantity?: number;
}

const sharedImage
	= "https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg";

export const defaultProductSeeds: DefaultProductSeed[] = [
	{
		slug: "barra-70",
		sku: "TORCA-70",
		name: {
			es: "Barra de Chocolate 70% Cacao",
			en: "70% Cacao Chocolate Bar"
		},
		shortDescription: {
			es: "Perfil intenso con notas a frutos secos y caramelo oscuro.",
			en: "Intense profile with notes of roasted nuts and dark caramel."
		},
		description: {
			es: "Elaborada con cacao nacional fino de aroma, esta barra celebra la pureza del grano ecuatoriano para un final elegante y persistente.",
			en: "Crafted with Nacional cacao beans, this bar celebrates Ecuador's pure cacao character with an elegant, lingering finish."
		},
		price: 5.5,
		weight: "80 g",
		images: [sharedImage],
		collection: "bars",
		origin: "Intag, Imbabura",
		tastingNotes: ["Panela", "Avellana", "Flores silvestres"],
		badges: ["Vegano", "Sin gluten"],
		featured: true,
		inventoryQuantity: 30
	},
	{
		slug: "barra-85",
		sku: "TORCA-85",
		name: {
			es: "Barra de Chocolate 85% Cacao",
			en: "85% Cacao Signature Bar"
		},
		shortDescription: {
			es: "Cacao robusto con notas herbales y final mineral.",
			en: "Robust cacao with herbal layers and a mineral finish."
		},
		description: {
			es: "Para los amantes del chocolate oscuro. Un perfil profundo que combina cacao tostado con delicados matices florales.",
			en: "For dark chocolate purists. A deep flavor profile blending roasted cacao with gentle floral nuances."
		},
		price: 6.25,
		weight: "80 g",
		images: [sharedImage],
		collection: "bars",
		origin: "Mindo, Pichincha",
		tastingNotes: ["Flores", "Madera tostada", "Melaza"],
		badges: ["Alto en cacao"],
		featured: true,
		inventoryQuantity: 24
	},
	{
		slug: "barra-naranja",
		sku: "TORCA-OR",
		name: {
			es: "Chocolate con Naranja Confitada",
			en: "Dark Chocolate with Candied Orange"
		},
		shortDescription: {
			es: "Equilibrio vibrante entre cacao y cítricos ecuatorianos.",
			en: "Vibrant balance between dark cacao and bright Ecuadorian citrus."
		},
		description: {
			es: "La naranja confitada otorga un toque caramelizado que ilumina el cacao profundo para una experiencia fresca y sofisticada.",
			en: "Candied orange peel adds a caramelized sparkle to deep cacao for a fresh, sophisticated experience."
		},
		price: 5.75,
		weight: "80 g",
		images: [sharedImage],
		collection: "bars",
		origin: "Los Ríos",
		tastingNotes: ["Cítricos", "Miel", "Cacao tostado"],
		featured: true,
		inventoryQuantity: 20
	},
	{
		slug: "barra-almendra",
		sku: "TORCA-ALM",
		name: {
			es: "Chocolate con Almendras Caramelizadas",
			en: "Dark Chocolate with Caramelized Almonds"
		},
		shortDescription: {
			es: "Crujiente, balanceado y con final dorado.",
			en: "Crunchy, balanced and warmly golden."
		},
		description: {
			es: "Almendras caramelizadas a fuego lento para realzar la cremosidad del cacao Torca.",
			en: "Slow-caramelized almonds enhance the creamy melt of Torca cacao."
		},
		price: 6,
		weight: "90 g",
		images: [sharedImage],
		collection: "bars",
		origin: "Santo Domingo",
		tastingNotes: ["Caramelo", "Nuez tostada", "Cacao cremoso"],
		badges: ["Sin conservantes"],
		inventoryQuantity: 18
	},
	{
		slug: "gift-box",
		sku: "TORCA-GIFT",
		name: {
			es: "Caja Degustación Torca",
			en: "Torca Tasting Gift Box"
		},
		shortDescription: {
			es: "Selección de cuatro barras icónicas listas para obsequiar.",
			en: "Curated selection of four iconic bars ready for gifting."
		},
		description: {
			es: "Presentación elegante con notas de cata y maridajes sugeridos.",
			en: "Elegant presentation that includes tasting notes and pairing suggestions."
		},
		price: 22,
		weight: "4 x 60 g",
		images: [sharedImage],
		collection: "gifts",
		inventoryQuantity: 12
	},
	{
		slug: "cacao-nibs",
		sku: "TORCA-NIBS",
		name: {
			es: "Nib de Cacao Caramelizado",
			en: "Caramelized Cacao Nibs"
		},
		shortDescription: {
			es: "Textura crocante para postres, yogures o snacks.",
			en: "Crunchy texture for desserts, yogurts or mindful snacking."
		},
		description: {
			es: "Nib de cacao tostado con panela de pequeños productores de la sierra ecuatoriana.",
			en: "Toasted cacao nibs candied with panela from small Andean producers."
		},
		price: 4.25,
		weight: "150 g",
		images: [sharedImage],
		collection: "pantry",
		inventoryQuantity: 28
	},
	{
		slug: "hot-chocolate",
		sku: "TORCA-HOT",
		name: {
			es: "Mezcla para Chocolate Caliente",
			en: "Drinking Chocolate Blend"
		},
		shortDescription: {
			es: "Derretido cremoso con especias suaves.",
			en: "Velvety melt with gentle spices."
		},
		description: {
			es: "Cacao molido en piedra listo para infusionar en leche o bebidas vegetales.",
			en: "Stone-ground cacao ready to whisk into milk or plant-based alternatives."
		},
		price: 7.4,
		weight: "250 g",
		images: [sharedImage],
		collection: "pantry",
		inventoryQuantity: 16
	},
	{
		slug: "cacao-powder",
		sku: "TORCA-POW",
		name: {
			es: "Cacao en Polvo Premium",
			en: "Premium Cacao Powder"
		},
		shortDescription: {
			es: "100% cacao natural, perfecto para repostería.",
			en: "100% natural cacao powder, perfect for baking and beverages."
		},
		description: {
			es: "Secado a baja temperatura para conservar antioxidantes y aroma.",
			en: "Low-temperature dried to preserve antioxidants and aroma."
		},
		price: 5.9,
		weight: "200 g",
		images: [sharedImage],
		collection: "pantry",
		badges: ["Sin azúcar añadida"],
		inventoryQuantity: 22
	}
];
