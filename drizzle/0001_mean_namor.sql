CREATE TABLE "shared_patients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"created_by_user_id" uuid,
	"created_by_username" text,
	"content_hash" text NOT NULL,
	"specialty" text NOT NULL,
	"difficulty" text NOT NULL,
	"personality_id" text NOT NULL,
	"patient_name" text NOT NULL,
	"patient_age" integer,
	"patient_sex" text,
	"chief_complaint" text NOT NULL,
	"loaded_case" jsonb NOT NULL,
	"patient_case_v1" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shared_patients_token_unique" UNIQUE("token"),
	CONSTRAINT "shared_patients_content_hash_unique" UNIQUE("content_hash")
);
--> statement-breakpoint
ALTER TABLE "shared_patients" ADD CONSTRAINT "shared_patients_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shared_patients_created_by_user_idx" ON "shared_patients" USING btree ("created_by_user_id");