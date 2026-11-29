export type User = {
  id: string;
  username: string;
  name: string;
  role: "admin" | "player";
  must_change_password: number;
  active: number;
  created_at: string;
  nickname?: string;
  avatar_color?: string;
};
export type Meeting = {
  id: string;
  title: string;
  played_at: string;
  location: string;
  created_by: string;
  cancelled: number;
  created_at: string;
  participants_json: string | null;
  tournament?: number;
};
export type Proposal = {
  id: string;
  title: string;
  starts_at: string;
  location: string;
  created_by: string;
  created_at: string;
  cancelled: number;
};
export type ProposalResponse = {
  proposal_id: string;
  user_id: string;
  response: "yes" | "maybe" | "no";
};
export type SetRow = {
  id: string;
  meeting_id: string;
  player_a: string;
  player_b: string;
  score_a: number;
  score_b: number;
  position: number;
  created_by: string;
  cancelled: number;
  created_at: string;
};
export type RankedUser = User & {
  rating: number;
  wins: number;
  losses: number;
  sets: number;
  lastDelta: number;
  streak: number;
};
export type RatedSet = SetRow & {
  rating_a: number;
  rating_b: number;
  delta_a: number;
  delta_b: number;
  meeting_title: string;
  played_at: string;
};
export type LeagueData = {
  user: User;
  users: User[];
  ranking: RankedUser[];
  meetings: Meeting[];
  sets: RatedSet[];
  totalSets: number;
  proposals: Proposal[];
  proposalResponses: ProposalResponse[];
  pauses: { meeting_id: string; user_id: string }[];
  announcement: {
    message: string;
    updated_by: string;
    updated_at: string;
  } | null;
};
