const fallbackProductVisualClass =
	"bg-[radial-gradient(circle_at_35%_20%,rgba(255,255,255,0.92),rgba(242,217,172,0.56)_42%,rgba(106,67,31,0.12))]";

export const productVisualClassBySlug: Record<string, string> = {
	"barra-70":
		"bg-[radial-gradient(circle_at_28%_18%,rgba(255,255,255,0.95),rgba(242,217,172,0.58)_42%,rgba(84,45,24,0.18))]",
	"barra-85":
		"bg-[radial-gradient(circle_at_32%_18%,rgba(255,255,255,0.92),rgba(197,172,136,0.48)_40%,rgba(34,22,18,0.24))]",
	"barra-naranja":
		"bg-[radial-gradient(circle_at_30%_18%,rgba(255,255,255,0.94),rgba(251,191,36,0.36)_42%,rgba(194,65,12,0.18))]",
	"barra-almendra":
		"bg-[radial-gradient(circle_at_35%_18%,rgba(255,255,255,0.95),rgba(229,197,139,0.5)_42%,rgba(120,74,37,0.18))]",
	"gift-box":
		"bg-[radial-gradient(circle_at_32%_18%,rgba(255,255,255,0.94),rgba(221,214,254,0.32)_42%,rgba(87,83,78,0.18))]",
	"cacao-nibs":
		"bg-[radial-gradient(circle_at_32%_18%,rgba(255,255,255,0.95),rgba(180,83,9,0.22)_42%,rgba(68,41,22,0.18))]",
	"hot-chocolate":
		"bg-[radial-gradient(circle_at_32%_18%,rgba(255,255,255,0.94),rgba(190,150,96,0.44)_42%,rgba(87,52,28,0.2))]",
	"cacao-powder":
		"bg-[radial-gradient(circle_at_32%_18%,rgba(255,255,255,0.94),rgba(168,162,158,0.36)_42%,rgba(68,64,60,0.18))]"
};

export function getProductVisualClass(productKey?: string): string {
	if (!productKey) return fallbackProductVisualClass;

	return productVisualClassBySlug[productKey] || fallbackProductVisualClass;
}
