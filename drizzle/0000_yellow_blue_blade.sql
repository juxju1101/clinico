CREATE TABLE "auth_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cases" (
	"id" text PRIMARY KEY NOT NULL,
	"department" text NOT NULL,
	"difficulty" integer NOT NULL,
	"recommended_duration_sec" integer NOT NULL,
	"diagnosis" text NOT NULL,
	"expected_next_step" text NOT NULL,
	"medical_truth" jsonb NOT NULL,
	"persona" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consultation_sessions" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"role_id" text NOT NULL,
	"role_name" text NOT NULL,
	"patient_name" text NOT NULL,
	"patient_meta" text NOT NULL,
	"difficulty" integer NOT NULL,
	"status" text NOT NULL,
	"elapsed_seconds" integer DEFAULT 0 NOT NULL,
	"started_at" text,
	"completed_at" text,
	"emotion" text DEFAULT 'neutral' NOT NULL,
	"case_key" text,
	"case_id" text,
	"personality_id" text,
	"overall_score" integer,
	"evaluation_status" text,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metrics" jsonb,
	"doctor_wrap_up" jsonb,
	"evaluation" jsonb,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_sessions_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" text NOT NULL,
	"guest_name" text NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"score" integer,
	"duration_sec" integer,
	"transcript" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revealed_facts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"feedback" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"username_normalized" text NOT NULL,
	"password_hash" text NOT NULL,
	"bio" text,
	"semester" integer,
	"university" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_normalized_unique" UNIQUE("username_normalized")
);
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultation_sessions" ADD CONSTRAINT "consultation_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "consultation_sessions_user_updated_idx" ON "consultation_sessions" USING btree ("user_id","updated_at");