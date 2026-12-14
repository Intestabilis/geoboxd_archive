import type { PoiFilters } from "../../api/pois.ts";
import { Button } from "../ui/button.tsx";
import { Filter, RotateCcw } from "lucide-react";

export const CATEGORY_LABELS: Record<string, string> = {
  museum: "Музеї",
  castle: "Замки, палаци та фортеці",
  place_of_worship: "Релігійні об'єкти",
  park: "Парки та ботанічні сади",
  nature_reserve: "Природні заповідники",
  monument: "Пам'ятники та меморіали",
  viewpoint: "Оглядові майданчики",
  theatre: "Театри та філармонії",
  gallery: "Художні галереї",
  ruins: "Історичні руїни та городища",
  theme_park: "Парки розваг та аквапарки",
  zoo: "Зоопарки та акваріуми",
  arts_centre: "Мистецькі та культурні центри",
  cinema: "Кінотеатри",
  attraction: "Туристичні атракції",
};

export const CATEGORY_COLORS: Record<string, string> = {
  museum: "#7c3aed", // Фіолетовий
  castle: "#d97706", // Бурштиновий / Фортифікація
  place_of_worship: "#eab308", // Золотий / Сакральний
  park: "#16a34a", // Зелений
  nature_reserve: "#059669", // Смарагдовий
  monument: "#64748b", // Сланцево-сірий
  viewpoint: "#0ea5e9", // Небесно-блакитний
  theatre: "#e11d48", // Рубіновий
  gallery: "#db2777", // Пурпуровий
  ruins: "#9a3412", // Теракотовий / Історичні руїни
  theme_park: "#f97316", // Помаранчевий
  zoo: "#65a30d", // Лаймово-зелений
  arts_centre: "#9333ea", // Пурпурно-фіолетовий
  cinema: "#4f46e5", // Індиго
  attraction: "#0284c7", // Синій
};

export const EFFORT_LABELS: Record<string, string> = {
  low: "Швидкий огляд (до 30–40 хв)",
  medium: "Середня тривалість (1–2 год)",
  high: "Тривале відвідування (2+ год)",
};

interface PoiFiltersBarProps {
  filters: Omit<PoiFilters, "bbox" | "region_name">;
  onChange: (newFilters: Omit<PoiFilters, "bbox" | "region_name">) => void;
  onReset: () => void;
}

/**
 * Монотонне сигмоїдальне калібрування косинусної схожості 64-вимірного простору
 * (де 1σ = 1/√64 = 0.125) у зрозумілу користувачу шкалу 50%–99%.
 */
export const formatMatchPercentage = (
  rawSimilarity: number | null | undefined,
): number | null => {
  if (
    rawSimilarity === null ||
    rawSimilarity === undefined ||
    Number.isNaN(rawSimilarity)
  ) {
    return null;
  }

  // Сигмоїда з центром зміщення μ = 0.05 та масштабом τ = 0.14
  const calibrated = 100 / (1 + Math.exp(-(rawSimilarity - 0.05) / 0.14));
  return Math.min(99, Math.max(50, Math.round(calibrated)));
};

export const PoiFiltersBar = ({
  filters,
  onChange,
  onReset,
}: PoiFiltersBarProps) => {
  const hasActiveFilters =
    filters.is_indoor !== undefined ||
    Boolean(filters.effort_level) ||
    Boolean(filters.primary_category);

  return (
    <div className="bg-muted/30 border rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Filter className="w-4 h-4 text-primary" />
          <span>Фільтри локацій</span>
        </div>
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground shadow-none"
            onClick={onReset}
          >
            <RotateCcw className="w-3 h-3 mr-1" />
            Скинути
          </Button>
        )}
      </div>

      {/* Тип локації: Просто неба / У приміщенні */}
      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">
          Формат відвідування
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: "Усі", value: undefined },
            { label: "Просто неба", value: 0 },
            { label: "Приміщення", value: 1 },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => onChange({ ...filters, is_indoor: opt.value })}
              className={`text-xs py-1.5 px-2 rounded-md border transition-colors font-medium ${
                filters.is_indoor === opt.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background hover:bg-muted text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Рівень фізичного навантаження (effort_level) */}
      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">
          Час на відвідування
        </label>
        <select
          value={filters.effort_level || ""}
          onChange={(e) =>
            onChange({ ...filters, effort_level: e.target.value || undefined })
          }
          className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          <option value="">Будь-яка тривалість</option>
          {Object.entries(EFFORT_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Категорія */}
      <div>
        <label className="block text-xs text-muted-foreground mb-1.5">
          Категорія
        </label>
        <select
          value={filters.primary_category || ""}
          onChange={(e) =>
            onChange({
              ...filters,
              primary_category: e.target.value || undefined,
            })
          }
          className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          <option value="">Усі категорії</option>
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
