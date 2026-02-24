export type QuestionType = 'poll' | 'word_cloud' | 'q_and_a' | 'info' | 'image';

export interface Session {
    id: string;
    code: string;
    active_question_id: string | null;
    created_at: string;
}

export interface Question {
    id: string;
    session_id: string;
    title: string;
    type: QuestionType;
    options: string[] | null;
    is_active: boolean;
    created_at: string;
}

export interface Response {
    id: string;
    question_id: string;
    session_id: string;
    answer: string;
    created_at: string;
}
