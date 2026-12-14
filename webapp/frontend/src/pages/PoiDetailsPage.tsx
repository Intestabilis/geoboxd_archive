import { useParams, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Button } from "../../components/ui/button";
import { Star, ArrowLeft, BookmarkPlus } from "lucide-react";

export const PoiDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const { data: poi, isLoading } = useQuery({
    queryKey: ["poi_details", id],
    queryFn: async () => {
      const res = await axios.get(`http://localhost:3000/api/pois/${id}`);
      return res.data;
    },
    enabled: !!id,
  });

  if (isLoading)
    return <div className="p-8 text-slate-500">Завантаження...</div>;
  if (!poi) return <div className="p-8 text-red-500">Об'єкт не знайдено</div>;

  return (
    <div className="w-full h-full overflow-y-auto bg-white absolute inset-0">
      <div className="w-full h-64 bg-slate-800 relative flex items-end justify-start p-8">
        <Button
          variant="ghost"
          className="absolute top-4 left-4 text-white hover:bg-white/20"
          onClick={() => navigate(-1)}
        >
          <ArrowLeft className="w-5 h-5 mr-2" /> Назад до мапи
        </Button>
        <h1 className="text-4xl font-bold text-white relative z-10">
          {poi.name}
        </h1>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 md:grid-cols-3 gap-12">
        <div className="md:col-span-2">
          <div className="flex items-center gap-4 text-sm text-slate-500 mb-8">
            <span className="uppercase font-semibold tracking-wider text-blue-600">
              {poi.primary_category?.replace("_", " ")}
            </span>
            <span>
              {poi.is_indoor ? "Закрите приміщення" : "Відкритий простір"}
            </span>
          </div>

          <div className="prose max-w-none text-slate-700 text-lg leading-relaxed">
            {poi.description ||
              poi.ml_text ||
              "Опис відсутній. Станьте першим, хто поділиться враженнями!"}
          </div>
        </div>

        <div className="space-y-6">
          <div className="p-6 bg-slate-50 rounded-xl border border-slate-100">
            <h3 className="font-semibold text-slate-900 mb-4">Ваша оцінка</h3>
            <div className="flex justify-between mb-6">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  className="text-slate-300 hover:text-yellow-400 transition-colors"
                >
                  <Star className="w-8 h-8" />
                </button>
              ))}
            </div>
            <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white">
              <BookmarkPlus className="w-4 h-4 mr-2" /> Додати у Watchlist
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
