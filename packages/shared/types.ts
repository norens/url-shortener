export interface Profile {
  id: string;
  email: string;
  plan: "free" | "pro" | "business";
  links_limit: number;
  created_at: string;
}
