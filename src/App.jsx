import { useState, useEffect, useCallback } from "react";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./lib/firebase";
import "./App.css";
import Login from "./Login";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Eye,
  X,
  Upload,
  Image as ImageIcon,
  Check,
  AlertCircle,
  Loader2,
  ChevronRight,
  FileText,
} from "lucide-react";

// ============= Constants =============
const TITLE_MAX_LENGTH = 100;
const SUBTITLE_MAX_LENGTH = 255;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const PAGE_SIZE = 10;

const PROGRAM_TYPES = [
  { value: "article", label: "Article" },
  { value: "portofolio", label: "Portfolio" },
  { value: "blog", label: "Blog" },
  { value: "news", label: "News" },
  { value: "press-release", label: "Press Release" },
];

// ============= Main App Component =============
function App() {
  const [user, setUser] = useState(null);

  // Check for existing session
  useEffect(() => {
    const token = localStorage.getItem("adminToken");
    const storedUser = localStorage.getItem("adminUser");
    if (token && storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  const handleLogin = (userData) => {
    setUser(userData);
  };

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("adminUser");
    setUser(null);
  };

  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  return <AdminDashboard user={user} onLogout={handleLogout} />;
}

// ============= Admin Dashboard Component =============
function AdminDashboard({ user, onLogout }) {
  // State
  const [programs, setPrograms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedType, setSelectedType] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editingProgram, setEditingProgram] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  // Pagination
  const [lastDoc, setLastDoc] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);

  // Form state
  const [formData, setFormData] = useState({
    title: "",
    subtitle: "",
    body: "",
    images: [],
    type: "article",
    isShowed: true,
  });
  const [formErrors, setFormErrors] = useState({});
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // ============= Fetch Programs from PolaPrograms Collection =============
  const fetchPrograms = useCallback(
    async (reset = false) => {
      try {
        setLoading(true);

        let q = query(
          collection(db, "PolaPrograms"),
          orderBy("createdAt", "desc"),
        );

        if (!reset && lastDoc) {
          q = query(q, startAfter(lastDoc), limit(PAGE_SIZE));
        } else {
          q = query(q, limit(PAGE_SIZE));
        }

        const snapshot = await getDocs(q);

        if (reset) {
          const filtered = snapshot.docs
            .filter((doc) => {
              const p = doc.data();
              if (searchTerm) {
                const searchLower = searchTerm.toLowerCase();
                return (
                  p.title?.toLowerCase().includes(searchLower) ||
                  p.subtitle?.toLowerCase().includes(searchLower) ||
                  p.body?.toLowerCase().includes(searchLower)
                );
              }
              return true;
            })
            .filter((doc) => {
              if (selectedType && selectedType !== "all") {
                return doc.data().type === selectedType;
              }
              return true;
            })
            .map((doc) => ({ id: doc.id, ...doc.data() }));

          setPrograms(filtered);
        } else {
          const filtered = snapshot.docs
            .filter((doc) => {
              const p = doc.data();
              if (searchTerm) {
                const searchLower = searchTerm.toLowerCase();
                return (
                  p.title?.toLowerCase().includes(searchLower) ||
                  p.subtitle?.toLowerCase().includes(searchLower) ||
                  p.body?.toLowerCase().includes(searchLower)
                );
              }
              return true;
            })
            .filter((doc) => {
              if (selectedType && selectedType !== "all") {
                return doc.data().type === selectedType;
              }
              return true;
            })
            .map((doc) => ({ id: doc.id, ...doc.data() }));

          if (reset) {
            setPrograms(filtered);
          } else {
            setPrograms((prev) => [...prev, ...filtered]);
          }
        }

        setLastDoc(snapshot.docs[snapshot.docs.length - 1]);
        setHasMore(snapshot.docs.length === PAGE_SIZE);

        if (reset) {
          const countQuery = query(collection(db, "PolaPrograms"));
          const countSnapshot = await getDocs(countQuery);
          setTotalCount(countSnapshot.size);
        }
      } catch (error) {
        console.error("Error fetching programs:", error);
        if (reset) {
          setPrograms([]);
          setTotalCount(0);
        }
        setHasMore(false);
      } finally {
        setLoading(false);
      }
    },
    [searchTerm, selectedType, lastDoc],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPrograms(true);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, selectedType]);

  // ============= Form Validation =============
  const validateForm = () => {
    const errors = {};

    if (!formData.title.trim()) {
      errors.title = "Title is required";
    } else if (formData.title.length > TITLE_MAX_LENGTH) {
      errors.title = `Title must be less than ${TITLE_MAX_LENGTH} characters`;
    }

    if (formData.subtitle.length > SUBTITLE_MAX_LENGTH) {
      errors.subtitle = `Subtitle must be less than ${SUBTITLE_MAX_LENGTH} characters`;
    }

    if (!formData.body.trim()) {
      errors.body = "Body content is required";
    }

    // Only require images for new programs (not editing)
    const hasValidImages = formData.images.some(
      (img) => img.cloudinaryUrl || img.file || img.localUrl,
    );
    if (!hasValidImages && !editingProgram) {
      errors.images = "At least one image is required";
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // ============= Submit Handler =============
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    try {
      setUploading(true);

      // Upload images first
      const uploadedImages = [];
      for (const image of formData.images) {
        // Existing Cloudinary URL or local URL
        if (image.cloudinaryUrl) {
          uploadedImages.push(image.cloudinaryUrl);
        } else if (image.file) {
          // Simulate upload progress
          for (let i = 0; i <= 100; i += 10) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            setUploadProgress(i);
          }

          // In a real app, you'd upload to Cloudinary here
          // For now, create a local URL
          const localUrl = URL.createObjectURL(image.file);
          uploadedImages.push(localUrl);
        }
        // Existing local URL from editing
        else if (image.localUrl && image.isExisting) {
          uploadedImages.push(image.localUrl);
        }
      }

      const programData = {
        title: formData.title,
        subtitle: formData.subtitle,
        body: formData.body,
        images: uploadedImages,
        type: formData.type,
        isShowed: formData.isShowed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (editingProgram) {
        await updateDoc(
          doc(db, "PolaPrograms", editingProgram.id),
          programData,
        );
        console.log("Program updated successfully");
      } else {
        await addDoc(collection(db, "PolaPrograms"), programData);
        console.log("Program created successfully");
      }

      setShowForm(false);
      resetForm();
      fetchPrograms(true);
    } catch (error) {
      console.error("Error saving program:", error);
      setFormErrors((prev) => ({
        ...prev,
        submit: "Failed to save program. Please try again.",
      }));
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  // ============= Delete Handler =============
  const handleDelete = async (programId) => {
    try {
      await deleteDoc(doc(db, "PolaPrograms", programId));
      console.log("Program deleted successfully");
      setDeleteConfirm(null);
      fetchPrograms(true);
    } catch (error) {
      console.error("Error deleting program:", error);
    }
  };

  // ============= Image Upload Handler =============
  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files);

    if (files.length === 0) return;

    const newImages = [];

    for (const file of files) {
      if (file.size > MAX_IMAGE_SIZE) {
        setFormErrors((prev) => ({
          ...prev,
          images: `File ${file.name} is too large. Maximum size is 10MB.`,
        }));
        continue;
      }

      if (!file.type.startsWith("image/")) {
        setFormErrors((prev) => ({
          ...prev,
          images: `File ${file.name} is not an image.`,
        }));
        continue;
      }

      const localUrl = URL.createObjectURL(file);
      newImages.push({
        localUrl,
        file,
        cloudinaryUrl: null,
      });
    }

    setFormData((prev) => ({
      ...prev,
      images: [...prev.images, ...newImages],
    }));
    setFormErrors((prev) => ({ ...prev, images: null }));
  };

  const removeImage = (index) => {
    const imageToRemove = formData.images[index];

    if (imageToRemove.localUrl) {
      URL.revokeObjectURL(imageToRemove.localUrl);
    }

    setFormData((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  };

  // ============= Reset Form =============
  const resetForm = () => {
    formData.images.forEach((img) => {
      if (img.localUrl) {
        URL.revokeObjectURL(img.localUrl);
      }
    });

    setFormData({
      title: "",
      subtitle: "",
      body: "",
      images: [],
      type: "article",
      isShowed: true,
    });
    setFormErrors({});
    setEditingProgram(null);
  };

  // ============= Format Date =============
  const formatDate = (timestamp) => {
    if (!timestamp) return "N/A";
    try {
      let date;
      if (timestamp.toDate) {
        date = timestamp.toDate();
      } else if (timestamp.seconds) {
        date = new Date(timestamp.seconds * 1000);
      } else {
        date = new Date(timestamp);
      }
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch (error) {
      console.error("Error formatting date:", error);
      return "Invalid Date";
    }
  };

  const handlePreview = (program) => {
    setEditingProgram(program);
    setShowPreview(true);
  };

  const handleEdit = (program) => {
    setEditingProgram(program);
    setFormData({
      title: program.title || "",
      subtitle: program.subtitle || "",
      body: program.body || "",
      images:
        program.images?.map((img) => {
          // Handle both string and object formats
          const url = typeof img === "string" ? img : img.url;
          return {
            localUrl: url,
            cloudinaryUrl: url,
            isExisting: true,
          };
        }) || [],
      type: program.type || "article",
      isShowed: program.isShowed ?? true,
    });
    setShowForm(true);
  };

  const openDeleteConfirm = (program) => {
    setDeleteConfirm(program);
  };

  // ============= Character Count Helper =============
  const getCharCount = (text, max) => {
    return { count: text?.length || 0, max };
  };

  const getImageUrl = (image) => {
    if (!image) return "";
    // Handle string format
    if (typeof image === "string") return image;
    return image?.url || image?.localUrl || "";
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
              <img
                src="https://res.cloudinary.com/dwcbcgccc/image/upload/v1740655534/image/ocguurf6c60hmpb6t1js.png"
                alt="Logo"
                className="w-10 h-10 object-contain"
              />
              <span>Program Admin</span>
            </h1>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  resetForm();
                  setShowForm(true);
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 active:scale-95 transition-all shadow-sm hover:shadow-md"
              >
                <Plus className="w-5 h-5" />
                <span className="hidden sm:inline font-medium">
                  Add Program
                </span>
              </button>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 rounded-lg">
                <span className="text-sm text-gray-700 hidden sm:inline max-w-[120px] truncate">
                  {user?.fullName || user?.username}
                </span>
                <button
                  onClick={onLogout}
                  className="text-sm text-gray-600 hover:text-gray-900 font-medium"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Search and Filters */}
        <div className="flex flex-col sm:flex-row gap-4 mb-8">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search programs..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent shadow-sm"
            />
          </div>
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="px-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent shadow-sm"
          >
            <option value="all">All Types</option>
            {PROGRAM_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </div>

        {/* Programs Count */}
        <p className="text-gray-600 mb-4">
          Showing {programs.length} of {totalCount} programs
        </p>

        {/* Programs List */}
        {loading && programs.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          </div>
        ) : programs.length === 0 ? (
          <div className="text-center py-12">
            <div className="bg-gray-100 rounded-full w-16 h-16 flex items-center justify-center mx-auto mb-4">
              <FileText className="w-8 h-8 text-gray-400" />
            </div>
            <p className="text-gray-600 mb-4">No programs found</p>
            <button
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className="px-6 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
            >
              Create your first program
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {programs.map((program) => (
              <ProgramCard
                key={program.id}
                program={program}
                onEdit={handleEdit}
                onDelete={openDeleteConfirm}
                onPreview={handlePreview}
                formatDate={formatDate}
              />
            ))}
          </div>
        )}

        {/* Load More */}
        {hasMore && !loading && (
          <button
            onClick={() => fetchPrograms(false)}
            className="w-full mt-8 py-3 bg-white border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
          >
            <ChevronRight className="w-5 h-5" />
            Load more programs
          </button>
        )}
      </main>

      {/* Program Form Modal */}
      {showForm && (
        <ProgramForm
          formData={formData}
          setFormData={setFormData}
          formErrors={formErrors}
          uploading={uploading}
          uploadProgress={uploadProgress}
          editingProgram={editingProgram}
          onSubmit={handleSubmit}
          onClose={() => {
            setShowForm(false);
            resetForm();
          }}
          onImageUpload={handleImageUpload}
          onRemoveImage={removeImage}
          getCharCount={getCharCount}
          getImageUrl={getImageUrl}
          TITLE_MAX_LENGTH={TITLE_MAX_LENGTH}
          SUBTITLE_MAX_LENGTH={SUBTITLE_MAX_LENGTH}
        />
      )}

      {/* Preview Modal */}
      {showPreview && editingProgram && (
        <ProgramPreview
          program={editingProgram}
          onClose={() => {
            setShowPreview(false);
            setEditingProgram(null);
          }}
          formatDate={formatDate}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <DeleteConfirmation
          program={deleteConfirm}
          onConfirm={() => handleDelete(deleteConfirm.id)}
          onCancel={() => setDeleteConfirm(null)}
        />
      )}
    </div>
  );
}

// ============= Program Card Component =============
function ProgramCard({ program, onEdit, onDelete, onPreview, formatDate }) {
  const getImageUrl = (images) => {
    if (!images || images.length === 0) return null;
    // Handle array of strings: ["url1", "url2"]
    if (typeof images[0] === "string") return images[0];
    // Handle array of objects: [{ url: "..." }, ...]
    return images[0]?.url || images[0]?.localUrl || null;
  };

  const imageUrl = getImageUrl(program.images);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-all duration-300">
      <div className="flex gap-6">
        {imageUrl && (
          <img
            src={imageUrl}
            alt={program.title}
            className="w-32 h-32 object-cover rounded-xl flex-shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-4 mb-2">
            <div>
              <h3 className="font-semibold text-gray-900 text-lg truncate">
                {program.title || "Untitled"}
              </h3>
              <p className="text-gray-500 text-sm mt-1">
                {program.subtitle || "No subtitle"}
              </p>
            </div>
            <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-sm capitalize flex-shrink-0">
              {program.type || "article"}
            </span>
          </div>
          <p className="text-gray-600 text-sm line-clamp-2 mb-4">
            {program.body?.replace(/<[^>]*>/g, "").slice(0, 150) ||
              "No content"}
            {(program.body?.length || 0) > 150 ? "..." : ""}
          </p>
          <div className="flex items-center justify-between">
            <span className="text-gray-400 text-sm">
              {formatDate(program.createdAt)}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onPreview(program)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                title="Preview"
              >
                <Eye className="w-5 h-5 text-gray-500" />
              </button>
              <button
                onClick={() => onEdit(program)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                title="Edit"
              >
                <Edit className="w-5 h-5 text-gray-500" />
              </button>
              <button
                onClick={() => onDelete(program)}
                className="p-2 hover:bg-red-50 rounded-lg transition-colors"
                title="Delete"
              >
                <Trash2 className="w-5 h-5 text-red-500" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============= Program Form Component =============
function ProgramForm({
  formData,
  setFormData,
  formErrors,
  uploading,
  uploadProgress,
  editingProgram,
  onSubmit,
  onClose,
  onImageUpload,
  onRemoveImage,
  getCharCount,
  getImageUrl,
  TITLE_MAX_LENGTH,
  SUBTITLE_MAX_LENGTH,
}) {
  const inputClasses =
    "w-full px-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all";
  const labelClasses = "block text-sm font-semibold text-gray-700 mb-2";
  const errorClasses = "text-red-500 text-sm mt-1";

  return (
    <div className="fixed inset-0 bg-black/60 z-50 overflow-y-auto backdrop-blur-sm">
      <div className="min-h-screen flex items-start justify-center p-4 py-8">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl my-8">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b">
            <h2 className="text-xl font-bold text-gray-900">
              {editingProgram ? "Edit Program" : "Create New Program"}
            </h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={onSubmit} className="p-6 space-y-6">
            {/* Title */}
            <div>
              <label className={labelClasses}>Title</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="Enter program title"
                className={inputClasses}
              />
              <div className="flex justify-end mt-1">
                <span
                  className={`text-xs ${
                    getCharCount(formData.title, TITLE_MAX_LENGTH).count >
                    TITLE_MAX_LENGTH
                      ? "text-red-500"
                      : "text-gray-400"
                  }`}
                >
                  {getCharCount(formData.title, TITLE_MAX_LENGTH).count} /{" "}
                  {TITLE_MAX_LENGTH}
                </span>
              </div>
              {formErrors.title && (
                <p className={errorClasses}>{formErrors.title}</p>
              )}
            </div>

            {/* Subtitle */}
            <div>
              <label className={labelClasses}>Subtitle</label>
              <input
                type="text"
                value={formData.subtitle}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, subtitle: e.target.value }))
                }
                placeholder="Enter program subtitle"
                className={inputClasses}
              />
              <div className="flex justify-end mt-1">
                <span
                  className={`text-xs ${
                    getCharCount(formData.subtitle, SUBTITLE_MAX_LENGTH).count >
                    SUBTITLE_MAX_LENGTH
                      ? "text-red-500"
                      : "text-gray-400"
                  }`}
                >
                  {getCharCount(formData.subtitle, SUBTITLE_MAX_LENGTH).count} /{" "}
                  {SUBTITLE_MAX_LENGTH}
                </span>
              </div>
              {formErrors.subtitle && (
                <p className={errorClasses}>{formErrors.subtitle}</p>
              )}
            </div>

            {/* Body */}
            <div>
              <label className={labelClasses}>Body Content</label>
              <textarea
                value={formData.body}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, body: e.target.value }))
                }
                placeholder="Enter program body content"
                rows={8}
                className={`${inputClasses} resize-none`}
              />
              <div className="flex justify-end mt-1">
                <span className="text-xs text-gray-400">
                  {getCharCount(formData.body).count} characters
                </span>
              </div>
              {formErrors.body && (
                <p className={errorClasses}>{formErrors.body}</p>
              )}
            </div>

            {/* Images */}
            <div>
              <label className={labelClasses}>Images</label>
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center hover:border-blue-500 transition-colors cursor-pointer relative">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={onImageUpload}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <Upload className="w-10 h-10 text-gray-400 mx-auto mb-2" />
                <p className="text-gray-600 font-medium">
                  Click to upload images
                </p>
                <p className="text-gray-400 text-sm mt-1">
                  Max 10MB per image, PNG, JPG, or WebP
                </p>
              </div>
              {formErrors.images && (
                <p className={errorClasses}>{formErrors.images}</p>
              )}

              {/* Image Previews */}
              {formData.images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-4">
                  {formData.images.map((image, index) => (
                    <div
                      key={index}
                      className="relative group aspect-video bg-gray-100 rounded-xl overflow-hidden"
                    >
                      <img
                        src={getImageUrl(image)}
                        alt={`Preview ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveImage(index)}
                        className="absolute top-2 right-2 p-1 bg-red-500 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Type and Show Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className={labelClasses}>Type</label>
                <select
                  value={formData.type}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, type: e.target.value }))
                  }
                  className={inputClasses}
                >
                  {PROGRAM_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClasses}>Visibility</label>
                <div className="flex items-center gap-3 mt-3">
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, isShowed: true }))
                    }
                    className={`flex-1 py-3 rounded-xl font-medium transition-all ${
                      formData.isShowed
                        ? "bg-blue-600 text-white"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <Check className="w-5 h-5" />
                      Show
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, isShowed: false }))
                    }
                    className={`flex-1 py-3 rounded-xl font-medium transition-all ${
                      !formData.isShowed
                        ? "bg-blue-600 text-white"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <X className="w-5 h-5" />
                      Hide
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Upload Progress */}
            {uploading && (
              <div className="bg-blue-50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-blue-600 font-medium">
                    {uploadProgress < 100
                      ? "Uploading images..."
                      : "Saving program..."}
                  </span>
                  <span className="text-blue-600 font-medium">
                    {uploadProgress}%
                  </span>
                </div>
                <div className="w-full bg-blue-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Submit Error */}
            {formErrors.submit && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
                <span className="text-red-700">{formErrors.submit}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-3 text-gray-600 font-medium hover:bg-gray-100 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-6 py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    {uploadProgress < 100 ? "Uploading..." : "Saving..."}
                  </>
                ) : editingProgram ? (
                  "Update Program"
                ) : (
                  "Create Program"
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

// ============= Program Preview Component =============
function ProgramPreview({ program, onClose, formatDate }) {
  const getImageUrl = (images) => {
    if (!images || images.length === 0) return null;
    // Handle array of strings: ["url1", "url2"]
    if (typeof images[0] === "string") return images[0];
    // Handle array of objects: [{ url: "..." }, ...]
    return images[0]?.url || images[0]?.localUrl || null;
  };

  const imageUrl = getImageUrl(program.images);

  return (
    <div className="fixed inset-0 bg-black/60 z-50 overflow-y-auto backdrop-blur-sm">
      <div className="min-h-screen flex items-start justify-center p-4 py-8">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl my-8">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b">
            <h2 className="text-xl font-bold text-gray-900">Program Preview</h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>

          {/* Content */}
          <div className="p-6">
            {imageUrl && (
              <img
                src={imageUrl}
                alt={program.title}
                className="w-full h-64 object-cover rounded-xl mb-6"
              />
            )}

            <div className="flex items-center gap-3 mb-4">
              <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-sm capitalize">
                {program.type || "article"}
              </span>
              <span className="text-gray-400 text-sm">
                {formatDate(program.createdAt)}
              </span>
            </div>

            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              {program.title || "Untitled"}
            </h1>
            <p className="text-gray-500 text-lg mb-6">
              {program.subtitle || "No subtitle"}
            </p>

            <div className="prose prose-blue max-w-none">
              {program.body ? (
                <div
                  dangerouslySetInnerHTML={{
                    __html: program.body.replace(/<[^>]*>/g, (match) => {
                      if (
                        match.startsWith("<h1") ||
                        match.startsWith("<h2") ||
                        match.startsWith("<h3")
                      ) {
                        return match.replace(
                          /<h([1-3])/,
                          '<h$1 class="text-xl font-bold text-gray-900 mb-3"',
                        );
                      }
                      if (match.startsWith("<p")) {
                        return match.replace(
                          "<p>",
                          '<p class="text-gray-600 mb-4 leading-relaxed">',
                        );
                      }
                      if (match.startsWith("<ul")) {
                        return '<ul class="list-disc pl-5 mb-4 text-gray-600">';
                      }
                      if (match.startsWith("<ol")) {
                        return '<ol class="list-decimal pl-5 mb-4 text-gray-600">';
                      }
                      return match;
                    }),
                  }}
                />
              ) : (
                <p className="text-gray-400 italic">No content</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============= Delete Confirmation Component =============
function DeleteConfirmation({ program, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="p-3 bg-red-100 rounded-full">
            <AlertCircle className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900">Delete Program</h3>
            <p className="text-gray-500 text-sm">
              Are you sure you want to delete "{program.title}"?
            </p>
          </div>
        </div>

        <p className="text-gray-600 mb-6">
          This action cannot be undone. The program will be permanently removed.
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-gray-600 font-medium hover:bg-gray-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

export default App;
