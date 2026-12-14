import { axiosClient } from "./axios-client.ts";

export interface ReviewItem {
  id: string;
  rating: number | null;
  comment: string | null;
  updated_at: string;
  user_id: string;
  username: string;
}

export interface PoiInteractionsResponse {
  stats: {
    avg_rating: number | null;
    ratings_count: number;
    travel_list_count: number;
    rating_distribution: Record<number, number>;
  };
  my_interaction: {
    id: string;
    rating: number | null;
    comment: string | null;
    in_travel_list: boolean;
  } | null;
  reviews: ReviewItem[];
}

export const fetchPoiInteractions = async (
  poiId: string,
): Promise<PoiInteractionsResponse> => {
  const response = await axiosClient.get<PoiInteractionsResponse>(
    `/api/interactions/poi/${poiId}`,
  );
  return response.data;
};

export const saveInteraction = async (data: {
  poi_id: string;
  rating?: number | null;
  comment?: string | null;
  in_travel_list?: boolean;
}) => {
  const response = await axiosClient.post("/api/interactions", data);
  return response.data;
};

export const fetchMyActivity = async () => {
  const response = await axiosClient.get("/api/interactions/me");
  return response.data;
};

export const deletePoiReview = async (poiId: string) => {
  const response = await axiosClient.delete(`/api/interactions/poi/${poiId}`);
  return response.data;
};
