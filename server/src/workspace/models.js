import mongoose from "mongoose";
import { define, text, ref } from "../models/shared.js";
export const VideoCache = define(
  "VideoCache",
  { _id: String, page: mongoose.Schema.Types.Mixed, calls: Number, expiresAt: Date },
  [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]],
);
export const Entry = define(
  "WorkspaceEntry",
  {
    student: ref("User"),
    kind: text(20),
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    completedAt: Date,
    mirrorHash: String,
    mirrorResume: ref("Resume",false),
    mirrorRevision: Number,
  },
  [
    [{ student: 1, kind: 1, createdAt: -1 }, {}],
    [
      { student: 1, kind: 1 },
      {
        unique: true,
        partialFilterExpression: { kind: { $in: ["resume", "coding"] } },
      },
    ],
  ],
);
export const CommunityPost = define(
  "CommunityPost",
  {
    author: ref("User"),
    body: text(1800),
    title: text(160,false),
    category: text(60,false),
    hidden: {type:Boolean,default:false},
    snapshot: text(12000,false),
    bookmarks: [ref("User")],
    likes: [ref("User")],
    comments: [
      {
        author: ref("User",false),
        body: text(500),
        parent: {type:mongoose.Schema.Types.ObjectId,default:null},
        depth: {type:Number,default:1},
        removed: {type:Boolean,default:false},
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  [[{ createdAt: -1 }, {}],[{category:1,_id:-1},{}]],
);
