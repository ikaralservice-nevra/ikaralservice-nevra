import { PrismaClient } from '@prisma/client';
import { ProductInput } from '@/types';
import { NotFoundError, ValidationError } from '@/lib/utils/errors';
import logger from '@/lib/utils/logger';

const prisma = new PrismaClient();

type ProductStatusType = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | 'OUT_OF_STOCK';

export class ProductService {
  /**
   * Get all products with optional filtering and pagination
   */
  static async getAllProducts(
    params: {
      search?: string;
      category?: string;
      brand?: string;
      status?: ProductStatusType;
      isFeatured?: boolean;
      isNew?: boolean;
      isBestseller?: boolean;
      minPrice?: number;
      maxPrice?: number;
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<{ products: any[]; total: number; totalPages: number }> {
    try {
      const {
        search,
        category,
        brand,
        status,
        isFeatured,
        isNew,
        isBestseller,
        minPrice,
        maxPrice,
        page = 1,
        pageSize = 12,
      } = params;

      const skip = (page - 1) * pageSize;

      // Build where clause
      const where: any = {
        ...(status && { status }),
        ...(isFeatured !== undefined && { isFeatured }),
        ...(isNew !== undefined && { isNew }),
        ...(isBestseller !== undefined && { isBestseller }),
        ...(minPrice !== undefined && { variants: { some: { price: { gte: minPrice } } } }),
        ...(maxPrice !== undefined && { variants: { some: { price: { lte: maxPrice } } } }),
      };

      // Search filter
      if (search) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { sku: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { shortDescription: { contains: search, mode: 'insensitive' } },
        ];
      }

      // Category filter
      if (category) {
        where.categories = {
          some: {
            category: {
              slug: category,
            },
          },
        };
      }

      // Brand filter
      if (brand) {
        where.brand = {
          slug: brand,
        };
      }

      // Get products with relations
      const [products, total] = await Promise.all([
        prisma.product.findMany({
          where,
          skip,
          take: pageSize,
          include: {
            brand: true,
            categories: { include: { category: true } },
            models: { include: { model: true } },
            variants: {
              include: {
                images: true,
                stocks: true,
              },
            },
            images: true,
            reviews: true,
            stocks: true,
            supplier: true,
          },
          orderBy: [
            { isFeatured: 'desc' },
            { isNew: 'desc' },
            { isBestseller: 'desc' },
            { createdAt: 'desc' },
          ],
        }),
        prisma.product.count({ where }),
      ]);

      const totalPages = Math.ceil(total / pageSize);

      // Transform to include computed fields
      const transformedProducts = products.map((p: any) => {
        const averageRating =
          p.reviews && p.reviews.length > 0
            ? p.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / p.reviews.length
            : 0;
        const reviewCount = p.reviews ? p.reviews.length : 0;
        const soldCount = p.reviews ? p.reviews.filter((r: any) => r.orderId).length : 0;

        // Transform categories to include full category data
        const categories = p.categories ? p.categories.map((pc: any) => pc.category) : [];

        // Transform models to include full model data
        const models = p.models ? p.models.map((pm: any) => pm.model) : [];

        return {
          ...p,
          averageRating,
          reviewCount,
          soldCount,
          categories,
          models,
        };
      });

      return {
        products: transformedProducts,
        total,
        totalPages,
      };
    } catch (error) {
      logger.error('Failed to get products', { error });
      throw new Error('Failed to fetch products');
    }
  }

  /**
   * Get product by ID
   */
  static async getProductById(id: string): Promise<any> {
    try {
      const product = await prisma.product.findUnique({
        where: { id },
        include: {
          brand: true,
          categories: { include: { category: true } },
          models: { include: { model: true } },
          variants: {
            include: {
              images: true,
              stocks: true,
            },
          },
          images: true,
          reviews: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  image: true,
                },
              },
              order: true,
            },
            where: { isApproved: true, isVisible: true },
            orderBy: { createdAt: 'desc' },
          },
          stocks: true,
          supplier: true,
          compatibilities: true,
        },
      });

      if (!product) {
        throw new NotFoundError('Product', id);
      }

      const averageRating =
        product.reviews && product.reviews.length > 0
          ? product.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / product.reviews.length
          : 0;
      const reviewCount = product.reviews ? product.reviews.length : 0;
      const soldCount = product.reviews ? product.reviews.filter((r: any) => r.orderId).length : 0;

      // Transform categories and models
      const categories = product.categories ? product.categories.map((pc: any) => pc.category) : [];
      const models = product.models ? product.models.map((pm: any) => pm.model) : [];

      return {
        ...product,
        averageRating,
        reviewCount,
        soldCount,
        categories,
        models,
      };
    } catch (error) {
      logger.error('Failed to get product by ID', { error, productId: id });
      if (error instanceof NotFoundError) throw error;
      throw new Error('Failed to fetch product');
    }
  }

  /**
   * Get product by slug
   */
  static async getProductBySlug(slug: string): Promise<any> {
    try {
      const product = await prisma.product.findUnique({
        where: { slug },
        include: {
          brand: true,
          categories: { include: { category: true } },
          models: { include: { model: true } },
          variants: {
            include: {
              images: true,
              stocks: true,
            },
          },
          images: true,
          reviews: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  image: true,
                },
              },
              order: true,
            },
            where: { isApproved: true, isVisible: true },
            orderBy: { createdAt: 'desc' },
          },
          stocks: true,
          supplier: true,
          compatibilities: true,
        },
      });

      if (!product) {
        throw new NotFoundError('Product', slug);
      }

      const averageRating =
        product.reviews && product.reviews.length > 0
          ? product.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / product.reviews.length
          : 0;
      const reviewCount = product.reviews ? product.reviews.length : 0;
      const soldCount = product.reviews ? product.reviews.filter((r: any) => r.orderId).length : 0;

      // Transform categories and models
      const categories = product.categories ? product.categories.map((pc: any) => pc.category) : [];
      const models = product.models ? product.models.map((pm: any) => pm.model) : [];

      return {
        ...product,
        averageRating,
        reviewCount,
        soldCount,
        categories,
        models,
      };
    } catch (error) {
      logger.error('Failed to get product by slug', { error, productSlug: slug });
      if (error instanceof NotFoundError) throw error;
      throw new Error('Failed to fetch product');
    }
  }

  /**
   * Create a new product
   */
  static async createProduct(input: ProductInput): Promise<any> {
    try {
      // Validate required fields
      if (!input.name || !input.slug || !input.description) {
        throw new ValidationError('Name, slug, and description are required');
      }

      // Check if slug already exists
      const existingProduct = await prisma.product.findUnique({
        where: { slug: input.slug },
      });

      if (existingProduct) {
        throw new ValidationError('Product with this slug already exists');
      }

      // Create product
      const product = await prisma.product.create({
        data: {
          sku: input.sku || `SKU-${Date.now()}`,
          barcode: input.barcode,
          name: input.name,
          slug: input.slug,
          description: input.description,
          shortDescription: input.shortDescription,
          status: (input.status as ProductStatusType) || 'PUBLISHED',
          isFeatured: input.isFeatured || false,
          isNew: input.isNew || false,
          isBestseller: input.isBestseller || false,
          weight: input.weight,
          length: input.length,
          width: input.width,
          height: input.height,
          isFragile: input.isFragile || false,
          brandId: input.brandId,
          // Connect categories through ProductCategory
          categories: input.categoryIds
            ? {
                create: input.categoryIds.map((categoryId) => ({
                  category: { connect: { id: categoryId } },
                })),
              }
            : undefined,
          // Connect models through ProductModel
          models: input.modelIds
            ? {
                create: input.modelIds.map((modelId) => ({
                  model: { connect: { id: modelId } },
                })),
              }
            : undefined,
          // Create variants
          variants: input.variants
            ? {
                create: input.variants.map((v) => ({
                  name: v.name,
                  value: v.value,
                  sku: v.sku,
                  price: v.price,
                  compareAtPrice: v.compareAtPrice,
                  costPrice: v.costPrice,
                  stock: v.stock || 0,
                  minStock: v.minStock || 0,
                  weight: v.weight,
                  isDefault: v.isDefault || false,
                  images: v.images
                    ? {
                        create: v.images.map((img) => ({
                          url: img.url,
                          altText: img.altText,
                          isPrimary: img.isPrimary || false,
                          order: img.order || 0,
                        })),
                      }
                    : undefined,
                })),
              }
            : undefined,
          // Create images
          images: input.images
            ? {
                create: input.images.map((img) => ({
                  url: img.url,
                  altText: img.altText,
                  isPrimary: img.isPrimary || false,
                  order: img.order || 0,
                })),
              }
            : undefined,
          // Create compatibilities
          compatibilities: input.compatibilities
            ? {
                create: input.compatibilities.map((c) => ({
                  brandId: c.brandId,
                  modelId: c.modelId,
                  componentType: c.componentType,
                  notes: c.notes,
                })),
              }
            : undefined,
        },
        include: {
          brand: true,
          categories: { include: { category: true } },
          models: { include: { model: true } },
          variants: {
            include: {
              images: true,
              stocks: true,
            },
          },
          images: true,
          compatibilities: true,
        },
      });

      // Transform categories and models
      const categories = product.categories ? product.categories.map((pc: any) => pc.category) : [];
      const models = product.models ? product.models.map((pm: any) => pm.model) : [];

      return {
        ...product,
        categories,
        models,
      };
    } catch (error) {
      logger.error('Failed to create product', { error, input });
      if (error instanceof ValidationError) throw error;
      throw new Error('Failed to create product');
    }
  }

  /**
   * Update a product
   */
  static async updateProduct(id: string, input: Partial<ProductInput>): Promise<any> {
    try {
      // Check if product exists
      const existingProduct = await prisma.product.findUnique({
        where: { id },
      });

      if (!existingProduct) {
        throw new NotFoundError('Product', id);
      }

      // Check if new slug conflicts with another product
      if (input.slug && input.slug !== existingProduct.slug) {
        const productWithSlug = await prisma.product.findUnique({
          where: { slug: input.slug },
        });

        if (productWithSlug) {
          throw new ValidationError('Product with this slug already exists');
        }
      }

      // Update product
      const product = await prisma.product.update({
        where: { id },
        data: {
          sku: input.sku,
          barcode: input.barcode,
          name: input.name,
          slug: input.slug,
          description: input.description,
          shortDescription: input.shortDescription,
          status: input.status as ProductStatusType | undefined,
          isFeatured: input.isFeatured,
          isNew: input.isNew,
          isBestseller: input.isBestseller,
          weight: input.weight,
          length: input.length,
          width: input.width,
          height: input.height,
          isFragile: input.isFragile,
          brandId: input.brandId,
        },
        include: {
          brand: true,
          categories: { include: { category: true } },
          models: { include: { model: true } },
          variants: {
            include: {
              images: true,
              stocks: true,
            },
          },
          images: true,
          compatibilities: true,
        },
      });

      // Transform categories and models
      const categories = product.categories ? product.categories.map((pc: any) => pc.category) : [];
      const models = product.models ? product.models.map((pm: any) => pm.model) : [];

      return {
        ...product,
        categories,
        models,
      };
    } catch (error) {
      logger.error('Failed to update product', { error, productId: id });
      if (error instanceof NotFoundError || error instanceof ValidationError) throw error;
      throw new Error('Failed to update product');
    }
  }

  /**
   * Delete a product
   */
  static async deleteProduct(id: string): Promise<any> {
    try {
      const product = await prisma.product.findUnique({
        where: { id },
      });

      if (!product) {
        throw new NotFoundError('Product', id);
      }

      // Soft delete
      const deletedProduct = await prisma.product.update({
        where: { id },
        data: {
          status: 'ARCHIVED' as ProductStatusType,
        },
        include: {
          brand: true,
          categories: { include: { category: true } },
          models: { include: { model: true } },
          variants: true,
          images: true,
        },
      });

      // Transform categories and models
      const categories = deletedProduct.categories ? deletedProduct.categories.map((pc: any) => pc.category) : [];
      const models = deletedProduct.models ? deletedProduct.models.map((pm: any) => pm.model) : [];

      return {
        ...deletedProduct,
        categories,
        models,
      };
    } catch (error) {
      logger.error('Failed to delete product', { error, productId: id });
      if (error instanceof NotFoundError) throw error;
      throw new Error('Failed to delete product');
    }
  }

  /**
   * Get featured products
   */
  static async getFeaturedProducts(limit: number = 8): Promise<any[]> {
    try {
      const products = await prisma.product.findMany({
        where: {
          isFeatured: true,
          status: 'PUBLISHED' as ProductStatusType,
        },
        take: limit,
        include: {
          brand: true,
          categories: { include: { category: true } },
          images: true,
          reviews: true,
          stocks: true,
          variants: {
            include: {
              stocks: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      return products.map((p: any) => {
        const averageRating =
          p.reviews && p.reviews.length > 0
            ? p.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / p.reviews.length
            : 0;
        const reviewCount = p.reviews ? p.reviews.length : 0;
        const soldCount = p.reviews ? p.reviews.filter((r: any) => r.orderId).length : 0;

        const categories = p.categories ? p.categories.map((pc: any) => pc.category) : [];

        return {
          ...p,
          averageRating,
          reviewCount,
          soldCount,
          categories,
        };
      });
    } catch (error) {
      logger.error('Failed to get featured products', { error });
      throw new Error('Failed to fetch featured products');
    }
  }

  /**
   * Get new arrivals
   */
  static async getNewArrivals(limit: number = 8): Promise<any[]> {
    try {
      const products = await prisma.product.findMany({
        where: {
          isNew: true,
          status: 'PUBLISHED' as ProductStatusType,
        },
        take: limit,
        include: {
          brand: true,
          categories: { include: { category: true } },
          images: true,
          reviews: true,
          stocks: true,
          variants: {
            include: {
              stocks: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      return products.map((p: any) => {
        const averageRating =
          p.reviews && p.reviews.length > 0
            ? p.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / p.reviews.length
            : 0;
        const reviewCount = p.reviews ? p.reviews.length : 0;
        const soldCount = p.reviews ? p.reviews.filter((r: any) => r.orderId).length : 0;

        const categories = p.categories ? p.categories.map((pc: any) => pc.category) : [];

        return {
          ...p,
          averageRating,
          reviewCount,
          soldCount,
          categories,
        };
      });
    } catch (error) {
      logger.error('Failed to get new arrivals', { error });
      throw new Error('Failed to fetch new arrivals');
    }
  }

  /**
   * Get best sellers
   */
  static async getBestSellers(limit: number = 8): Promise<any[]> {
    try {
      const products = await prisma.product.findMany({
        where: {
          isBestseller: true,
          status: 'PUBLISHED' as ProductStatusType,
        },
        take: limit,
        include: {
          brand: true,
          categories: { include: { category: true } },
          images: true,
          reviews: true,
          stocks: true,
          variants: {
            include: {
              stocks: true,
            },
          },
        },
        orderBy: [
          { createdAt: 'desc' },
        ],
      });

      return products.map((p: any) => {
        const averageRating =
          p.reviews && p.reviews.length > 0
            ? p.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / p.reviews.length
            : 0;
        const reviewCount = p.reviews ? p.reviews.length : 0;
        const soldCount = p.reviews ? p.reviews.filter((r: any) => r.orderId).length : 0;

        const categories = p.categories ? p.categories.map((pc: any) => pc.category) : [];

        return {
          ...p,
          averageRating,
          reviewCount,
          soldCount,
          categories,
        };
      });
    } catch (error) {
      logger.error('Failed to get best sellers', { error });
      throw new Error('Failed to fetch best sellers');
    }
  }

  /**
   * Search products
   */
  static async searchProducts(query: string, limit: number = 10): Promise<any[]> {
    try {
      const products = await prisma.product.findMany({
        where: {
          status: 'PUBLISHED' as ProductStatusType,
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { sku: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
            { shortDescription: { contains: query, mode: 'insensitive' } },
            {
              brand: {
                name: { contains: query, mode: 'insensitive' },
              },
            },
            {
              categories: {
                some: {
                  category: {
                    name: { contains: query, mode: 'insensitive' },
                  },
                },
              },
            },
          ],
        },
        take: limit,
        include: {
          brand: true,
          categories: { include: { category: true } },
          images: true,
          reviews: true,
          stocks: true,
          variants: {
            include: {
              stocks: true,
            },
          },
        },
        orderBy: [
          { isFeatured: 'desc' },
          { isNew: 'desc' },
          { isBestseller: 'desc' },
          { createdAt: 'desc' },
        ],
      });

      return products.map((p: any) => {
        const averageRating =
          p.reviews && p.reviews.length > 0
            ? p.reviews.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / p.reviews.length
            : 0;
        const reviewCount = p.reviews ? p.reviews.length : 0;
        const soldCount = p.reviews ? p.reviews.filter((r: any) => r.orderId).length : 0;

        const categories = p.categories ? p.categories.map((pc: any) => pc.category) : [];

        return {
          ...p,
          averageRating,
          reviewCount,
          soldCount,
          categories,
        };
      });
    } catch (error) {
      logger.error('Failed to search products', { error, query });
      throw new Error('Failed to search products');
    }
  }
}

export default ProductService;