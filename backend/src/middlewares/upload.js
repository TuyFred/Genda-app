const path = require('path');
const fs = require('fs');
const multer = require('multer');

const uploadRoot = path.join(__dirname, '../../uploads');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

ensureDir(uploadRoot);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureDir(uploadRoot);
    cb(null, uploadRoot);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.pdf', '.doc', '.docx'].includes(
      ext
    )
      ? ext
      : '.jpg';
    const kind = (req.uploadKind || 'file').replace(/[^a-z0-9_-]/gi, '');
    cb(null, `${kind}_${req.user?.id || 'anon'}_${Date.now()}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const ok =
    /^image\/(jpeg|jpg|png|webp|gif|heic|heif)$/i.test(file.mimetype) ||
    file.mimetype === 'application/pdf' ||
    file.mimetype === 'application/msword' ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (!ok) return cb(new Error('Only images, PDF or Word documents are allowed'));
  cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 12 * 1024 * 1024 },
});

function publicUploadUrl(filename) {
  return `/uploads/${filename}`;
}

module.exports = { upload, uploadRoot, publicUploadUrl };
