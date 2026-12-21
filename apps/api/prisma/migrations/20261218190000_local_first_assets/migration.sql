-- M13: make imported local masters first-class graph assets without storing paths or bytes.
-- PostgreSQL requires a newly-added enum value to commit before a later transaction may use it.
ALTER TYPE "AssetSource" ADD VALUE IF NOT EXISTS 'LOCAL_IMPORT';
