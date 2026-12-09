import type { Pagination } from "@/api/shared";

const MAX_LIMIT = 100;
type PaginationProps = Readonly<{
    count: number;
    pagination: Pagination;
    loading: boolean;
    handlePageChange: (page:number)=> void;
    handleLimitChange: (limit:number)=> void
}>


export function Pagination({
    count,
    pagination,
    loading,
    handleLimitChange, 
    handlePageChange}:PaginationProps) 
{
   const handleLimitChangeEvent = (
        e: React.ChangeEvent<HTMLInputElement>
    ) => {
        const limitValue = Number(e.target.value);

        if (
            !Number.isInteger(limitValue) ||
            limitValue > MAX_LIMIT ||
            limitValue < 1
        ) {
            return;
        }

        handleLimitChange(limitValue);
    };

    const handlePageChangeEvent = (incr: number) => {
        const nextPage = Math.max(
            1,
            Math.min(pagination.totalPages || 1, pagination.page + incr)
        );

        if (nextPage !== pagination.page) {
            handlePageChange(nextPage);
        }
    };

    return (
        <div className='pagination'>
            {!loading && <>
            <div className="page">
                <button 
                    aria-disabled={pagination.page <= 1}
                    className='page-action-icon'
                    onClick={()=>handlePageChangeEvent(-1)}
                >
                    &lt;
                </button>
                <span>{`page ${pagination.page}`}</span>
                <button 
                    aria-disabled={pagination.page >= pagination.totalPages}
                    className='page-action-icon'
                    onClick={()=>handlePageChangeEvent(1)}
                >
                    &gt;
                </button>
            </div>
            <div className='item-counts'>
                <p>{`showing ${count}/${pagination.total}, total pages: ${pagination.totalPages}`}</p>
                <span className='limit'>
                    <label htmlFor="limit">limit</label>
                    <input type='number' 
                        max={40} 
                        min={1} 
                        step={1} 
                        onChange={handleLimitChangeEvent}
                        value={pagination.limit}
                    />
                </span>
            </div>
            </>
            }
        </div>
    )
}