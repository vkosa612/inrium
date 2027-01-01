import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { HomeService } from './home.service';
import { SearchQueryDto } from './dto/search-query.dto';
import { HomeDto, SearchResponseDto, SitemapDto } from './dto/home-response.dto';

@ApiTags('home')
@Public()
@Controller()
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get('home')
  @ApiOperation({ summary: 'Aggregated homepage data (featured, news, articles, systems, stats)' })
  getHome(): Promise<HomeDto> {
    return this.homeService.getHome();
  }

  @Get('search')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Global search across content, help and systems' })
  search(@Query() query: SearchQueryDto): Promise<SearchResponseDto> {
    return this.homeService.search(query.q ?? '');
  }

  @Get('sitemap')
  @ApiOperation({ summary: 'All published URLs for sitemap generation' })
  getSitemap(): Promise<SitemapDto> {
    return this.homeService.getSitemap();
  }
}
